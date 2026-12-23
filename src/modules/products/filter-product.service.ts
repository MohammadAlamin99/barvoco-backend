import { Injectable, Inject } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { Prisma, ProductStatus } from "@prisma/client";
import { ProductFilterQuery } from "src/@types/product-filter-query.type";
import {
  CampaignDiscount,
  CampaignsService,
} from "../campaigns/campaigns.service";
import { buildProductSearchCondition } from "./products-read.service";

@Injectable()
export class FilterProductService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly campaignsService: CampaignsService,
  ) {}

  // Recursively resolve a category + all its sub/child category ids
  private async getCategoryAndDescendantIds(
    categoryId: string,
  ): Promise<string[]> {
    const result = await this.prisma.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE category_tree AS (
        SELECT id FROM categories WHERE id = ${categoryId}
        UNION ALL
        SELECT c.id FROM categories c
        INNER JOIN category_tree ct ON c.parent_id = ct.id
      )
      SELECT id FROM category_tree
    `;
    return result.map((r) => r.id);
  }

  // category_slug category_id wins if both are sent.
  private async resolveCategoryId(
    query: ProductFilterQuery,
  ): Promise<string | null> {
    if (query.category_id) return query.category_id;

    if (query.category_slug) {
      const category = await this.prisma.categories.findUnique({
        where: { slug: query.category_slug },
        select: { id: true },
      });
      return category?.id ?? null;
    }

    return null;
  }

  // Attach computed display fields
  private decorateProduct<
    T extends {
      regular_price: Prisma.Decimal;
      sell_price: Prisma.Decimal;
      quantity: number;
      is_variant_mandatory: boolean;
      variants?: { id: string; stock: number; price: Prisma.Decimal }[];
    },
  >(product: T) {
    const regular = Number(product.regular_price);

    // main sell_price 0 হলে variants এর মধ্যে সর্বনিম্ন price fallback হিসেবে ব্যবহার করা
    const variantPrices = (product.variants ?? [])
      .map((v) => Number(v.price))
      .filter((p) => !isNaN(p) && p > 0);
    const lowestVariantPrice =
      variantPrices.length > 0 ? Math.min(...variantPrices) : 0;

    const sell =
      Number(product.sell_price) > 0
        ? Number(product.sell_price)
        : lowestVariantPrice;

    const discount_percent =
      regular > 0 && sell > 0 && sell < regular
        ? Math.round(((regular - sell) / regular) * 100)
        : 0;

    const totalStock = product.is_variant_mandatory
      ? (product.variants ?? []).reduce((sum, v) => sum + v.stock, 0)
      : product.quantity;

    return {
      ...product,
      sell_price: sell,
      discount_percent,
      in_stock: totalStock > 0,
      stock_count: totalStock,
    };
  }

  async findAll(query: ProductFilterQuery) {
    const page = Number(query.page) || 1;
    const rawLimit = Number(query.limit) || 20;
    const limit = Math.min(Math.max(rawLimit, 1), 60);
    const skip = (page - 1) * limit;

    const cacheKey = `products:filter:${JSON.stringify(query)}`;
    const cachedData = await this.cacheManager.get(cacheKey);
    if (cachedData) return cachedData;

    const where: Prisma.ProductsWhereInput = {
      status: ProductStatus.PUBLISHED,
    };

    // 🗂️ Category filter — supports category_id, category_ids, or category_slug
    const allInputCategoryIds: string[] = [];
    if (query.category_ids) {
      allInputCategoryIds.push(
        ...query.category_ids
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    }
    const resolvedCategoryId = await this.resolveCategoryId(query);
    if (resolvedCategoryId) {
      allInputCategoryIds.push(resolvedCategoryId);
    }

    if (allInputCategoryIds.length > 0) {
      const descendantIdsArrays = await Promise.all(
        allInputCategoryIds.map((id) => this.getCategoryAndDescendantIds(id)),
      );
      const categoryIds = Array.from(new Set(descendantIdsArrays.flat()));
      where.OR = [
        { category_id: { in: categoryIds } },
        { product_categories: { some: { category_id: { in: categoryIds } } } },
      ];
    }

    // 🏢 Brand filter (supports brand_id or brand_slug, multi-select)
    if (query.brand_id) {
      const brandIds = query.brand_id.split(",").filter(Boolean);
      where.brand_id = { in: brandIds };
    } else if (query.brand_slug) {
      const brandSlugs = query.brand_slug.split(",").filter(Boolean);
      where.brand = { slug: { in: brandSlugs } };
    }

    // 💰 Price filter (based on sell_price)
    if (query.min_price || query.max_price) {
      where.sell_price = {};
      if (query.min_price) where.sell_price.gte = Number(query.min_price);
      if (query.max_price) where.sell_price.lte = Number(query.max_price);
    }

    // 🏷️ Tag filter
    if (query.tag_id) {
      const tagIds = query.tag_id.split(",").filter(Boolean);
      where.product_tags = { some: { tag_id: { in: tagIds } } };
    } else if (query.tag_slug) {
      const tagSlugs = query.tag_slug.split(",").filter(Boolean);
      where.product_tags = { some: { tag: { slug: { in: tagSlugs } } } };
    } else if (query.tag) {
      where.product_tags = {
        some: {
          tag: {
            OR: [
              { slug: { equals: query.tag, mode: "insensitive" } },
              { name: { equals: query.tag, mode: "insensitive" } },
            ],
          },
        },
      };
    }

    // 🔍 Search by name, slug, sku, meta_tags, tags, category, brand (multi-term support)
    if (query.search) {
      where.AND = [buildProductSearchCondition(query.search)];
    }

    // 🎯 Sorting with Priority Logic
    let orderBy: Prisma.ProductsOrderByWithRelationInput[] = [];

    switch (query.sort) {
      case "price_asc":
        orderBy = [{ sell_price: "asc" }, { priority: "desc" }];
        break;
      case "price_desc":
        orderBy = [{ sell_price: "desc" }, { priority: "desc" }];
        break;
      case "popular":
        orderBy = [{ avg_rating: "desc" }, { priority: "desc" }];
        break;
      case "trending":
        orderBy = [{ view_count: "desc" }, { priority: "desc" }];
        break;
      case "newest":
        orderBy = [{ created_at: "desc" }, { priority: "desc" }];
        break;
      // case "featured":
      default:
        // 👉 বাই-ডিফল্ট (যখন কোনো সর্ট সিলেক্ট করা থাকবে না):
        // ১. যার priority বেশি (desc) সে সবার আগে থাকবে।
        // ২. priority সমান হলে নতুন প্রোডাক্ট (created_at desc) আগে আসবে।
        orderBy = [{ priority: "desc" }, { created_at: "desc" }];
        break;
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.products.count({ where }),
      this.prisma.products.findMany({
        where,
        skip,
        take: limit,
        orderBy, // 👈 priority অনুযায়ী সাজানো কোয়েরি
        select: {
          id: true,
          uid: true,
          name: true,
          slug: true,
          images: true,
          priority: true, // 👈 priority সিলেক্টে যুক্ত করা হয়েছে
          regular_price: true,
          sell_price: true,
          avg_rating: true,
          total_reviews: true,
          quantity: true,
          is_variant_mandatory: true,
          view_count: true,
          brand: { select: { id: true, name: true, slug: true } },
          category: { select: { id: true, name: true, slug: true } },
          product_categories: {
            select: {
              category: { select: { id: true, name: true, slug: true } },
            },
          },
          variants: { select: { id: true, stock: true, price: true, images: true } },
        },
      }),
    ]);

    const discountMap = (await this.campaignsService.getDiscountMapForProducts(
      data.map((p) => p.id),
    )) as Map<string, CampaignDiscount>;

    const decoratedData = data.map((product) => {
      const decorated = this.decorateProduct(product);
      const campaignDiscount = discountMap.get(product.id);

      return {
        ...decorated,
        campaign_discount: campaignDiscount || null,
        final_price: campaignDiscount
          ? this.campaignsService.calculateFinalPrice(
              decorated.sell_price,
              campaignDiscount,
            )
          : decorated.sell_price,
      };
    });

    const result = {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data: decoratedData,
    };

    // Cache for 2 minutes
    await this.cacheManager.set(cacheKey, result, 2 * 60 * 1000);

    return result;
  }

  // Category sidebar counts (supports brand contextual filtering)
  async getCategoryFilterOptions(query?: ProductFilterQuery) {
    const cacheKey = `products:filter:categories:${JSON.stringify(query || {})}`;
    const cached = await this.cacheManager.get(cacheKey);
    if (cached) return cached;

    const brandIds = query?.brand_id
      ? query.brand_id.split(",").filter(Boolean)
      : undefined;

    const categories = await this.prisma.categories.findMany({
      where: { status: "active" },
      select: {
        id: true,
        name: true,
        slug: true,
        parent_id: true,
      },
      orderBy: { priority: "desc" },
    });

    const withCounts = await Promise.all(
      categories.map(async (cat) => {
        const descendantIds = await this.getCategoryAndDescendantIds(cat.id);
        const whereInput: Prisma.ProductsWhereInput = {
          OR: [
            { category_id: { in: descendantIds } },
            {
              product_categories: {
                some: { category_id: { in: descendantIds } },
              },
            },
          ],
          status: ProductStatus.PUBLISHED,
        };
        if (brandIds && brandIds.length > 0) {
          whereInput.brand_id = { in: brandIds };
        }
        const count = await this.prisma.products.count({ where: whereInput });
        return {
          ...cat,
          product_count: count,
          _count: { products: count },
        };
      }),
    );

    await this.cacheManager.set(cacheKey, withCounts, 1 * 60 * 1000);
    return withCounts;
  }

  // Brand sidebar counts
  async getBrandFilterOptions() {
    const cacheKey = "products:filter:brands";
    const cached = await this.cacheManager.get(cacheKey);
    if (cached) return cached;

    const brands = await this.prisma.brands.findMany({
      where: { status: "active" },
      select: { id: true, name: true, slug: true, logo_url: true },
      orderBy: { priority: "desc" },
    });

    const withCounts = await Promise.all(
      brands.map(async (brand) => {
        const count = await this.prisma.products.count({
          where: { brand_id: brand.id, status: ProductStatus.PUBLISHED },
        });
        return {
          ...brand,
          product_count: count,
          _count: { products: count },
        };
      }),
    );

    await this.cacheManager.set(cacheKey, withCounts, 5 * 60 * 1000);
    return withCounts;
  }

  // Price range bounds (for the slider's min/max)
  async getPriceRange() {
    const result = await this.prisma.products.aggregate({
      where: { status: ProductStatus.PUBLISHED },
      _min: { sell_price: true },
      _max: { sell_price: true },
    });

    return {
      min: Number(result._min.sell_price ?? 0),
      max: Number(result._max.sell_price ?? 0),
    };
  }

  async getFilterOptions(query: ProductFilterQuery) {
    const [brands, categories, priceRange] = await Promise.all([
      this.getBrandFilterOptions(),
      this.getCategoryFilterOptions(query),
      this.getPriceRange(),
    ]);
    return { brands, categories, priceRange };
  }
}
