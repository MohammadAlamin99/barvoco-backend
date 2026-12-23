import { Injectable, NotFoundException, Inject } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { Prisma, ProductStatus } from "@prisma/client";
import { ProductQuery } from "src/@types/product-query.type";
import { SearchProductDto, ProductSort } from "./dto/search-product.dto";
import {
  CampaignsService,
  CampaignDiscount,
} from "../campaigns/campaigns.service";

export type { CampaignDiscount };

export function buildProductSearchCondition(
  searchTerm: string,
): Prisma.ProductsWhereInput {
  const trimmed = searchTerm.trim();
  if (!trimmed) return {};

  const singleTermCondition = (term: string): Prisma.ProductsWhereInput => ({
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      { slug: { contains: term, mode: "insensitive" } },
      { sku: { contains: term, mode: "insensitive" } },
      { barcode: { contains: term, mode: "insensitive" } },
      { search_tags: { contains: term, mode: "insensitive" } },
      { meta_tags: { contains: term, mode: "insensitive" } },
      { short_description: { contains: term, mode: "insensitive" } },
      { category: { name: { contains: term, mode: "insensitive" } } },
      {
        product_categories: {
          some: {
            category: {
              OR: [
                { name: { contains: term, mode: "insensitive" } },
                { slug: { contains: term, mode: "insensitive" } },
              ],
            },
          },
        },
      },
      { brand: { name: { contains: term, mode: "insensitive" } } },
      {
        product_tags: {
          some: {
            tag: {
              OR: [
                { name: { contains: term, mode: "insensitive" } },
                { slug: { contains: term, mode: "insensitive" } },
              ],
            },
          },
        },
      },
    ],
  });

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return {
      OR: [
        singleTermCondition(trimmed),
        {
          AND: words.map((w) => ({
            OR: [
              { name: { contains: w, mode: "insensitive" } },
              { slug: { contains: w, mode: "insensitive" } },
              { sku: { contains: w, mode: "insensitive" } },
              { search_tags: { contains: w, mode: "insensitive" } },
              { category: { name: { contains: w, mode: "insensitive" } } },
              {
                product_categories: {
                  some: {
                    category: {
                      name: { contains: w, mode: "insensitive" },
                    },
                  },
                },
              },
              { brand: { name: { contains: w, mode: "insensitive" } } },
            ],
          })),
        },
      ],
    };
  }

  return singleTermCondition(trimmed);
}

@Injectable()
export class ProductsReadService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly campaignsService: CampaignsService,
  ) {}

  // Get All Products with Deep Filtering & Redis Caching Interceptor
  async findAll(query: ProductQuery & { bypassCache?: string }) {
    const page = Number(query.page) || 1;
    const rawLimit = Number(query.limit) || 10;
    const limit = Math.min(Math.max(rawLimit, 1), 60);
    const skip = (page - 1) * limit;
    const search = query.search ?? "";
    const category_id = query.category_id ?? "";
    const brand_id = query.brand_id ?? "";
    const status = query.status ?? "";
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
    const rawMin = query.minPrice ?? (query as any).min_price;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
    const rawMax = query.maxPrice ?? (query as any).max_price;
    const minPrice =
      rawMin !== undefined && !isNaN(Number(rawMin)) ? Number(rawMin) : 0;
    const maxPrice =
      rawMax !== undefined && !isNaN(Number(rawMax)) ? Number(rawMax) : 9999999;

    // Check if cache bypass flag is true (sent as string via URL search params)
    const shouldBypass = query.bypassCache === "true";

    // unique redis cache key generate
    const cacheKey = `products:list:page_${page}:limit_${limit}:search_${search}:cat_${category_id}:brand_${brand_id}:status_${status}:price_${minPrice}_${maxPrice}`;

    // 🚀 FIXED: Skip checking cache completely if requested by admin console layout
    if (!shouldBypass) {
      const cachedData = await this.cacheManager.get(cacheKey);
      if (cachedData) return cachedData;
    } else {
      console.log(
        "🚀 Admin Dashboard Refresh: Fetching fresh rows directly from Prisma.",
      );
    }

    const tag_id = query.tag_id ?? "";
    const tag_slug = query.tag_slug ?? "";
    const tag = query.tag ?? "";

    // dynamic where conditions query block
    const where: Prisma.ProductsWhereInput = {
      sell_price: { gte: minPrice, lte: maxPrice },
    };

    if (search) {
      where.AND = [buildProductSearchCondition(search)];
    }

    const rawCategoryIds = (query as any).category_ids;
    const resolvedCatIds = Array.from(
      new Set([
        ...(category_id ? category_id.split(",") : []),
        ...(rawCategoryIds
          ? Array.isArray(rawCategoryIds)
            ? rawCategoryIds
            : String(rawCategoryIds).split(",")
          : []),
      ]),
    )
      .map((s) => s.trim())
      .filter(Boolean);

    if (resolvedCatIds.length > 0) {
      where.OR = [
        { category_id: { in: resolvedCatIds } },
        { product_categories: { some: { category_id: { in: resolvedCatIds } } } },
      ];
    }
    if (brand_id) where.brand_id = brand_id;
    if (status) where.status = status as ProductStatus;

    if (tag_id) {
      where.product_tags = { some: { tag_id } };
    } else if (tag_slug) {
      where.product_tags = {
        some: { tag: { slug: { equals: tag_slug, mode: "insensitive" } } },
      };
    } else if (tag) {
      where.product_tags = {
        some: {
          tag: {
            OR: [
              { slug: { equals: tag, mode: "insensitive" } },
              { name: { equals: tag, mode: "insensitive" } },
            ],
          },
        },
      };
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.products.count({ where }),
      this.prisma.products.findMany({
        where,
        skip,
        take: limit,
        include: {
          category: true,
          product_categories: {
            include: { category: true },
            orderBy: { position: "asc" },
          },
          variants: true,
          product_tags: { include: { tag: true } },
        },
        orderBy: { priority: "desc" },
      }),
    ]);

    const result = {
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      data,
    };

    // 🚀 FIXED: Save in redis only if we aren't bypassing the cache layer
    if (!shouldBypass) {
      await this.cacheManager.set(cacheKey, result, 5 * 60 * 1000);
    }

    return result;
  }

  // 🚀 Get all selectable products (for campaigns, promotions, bulk selectors)
  async getSelectableProductIds(status?: string) {
    const where = status
      ? { status: status as any }
      : { status: { in: ["PUBLISHED", "OUT_OF_STOCK"] as any } };

    return this.prisma.products.findMany({
      where,
      select: {
        id: true,
        name: true,
        sku: true,
        sell_price: true,
        images: true,
        category: {
          select: {
            name: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });
  }

  // Get Single Product by ID or Slug
  async findOne(idOrSlug: string, ip: string) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrSlug,
      );

    const product = await this.prisma.products.findUnique({
      where: isUuid ? { id: idOrSlug } : { slug: idOrSlug },
      include: {
        category: true,
        product_categories: {
          include: {
            category: true,
          },
          orderBy: { position: "asc" },
        },
        variants: true,
        product_tags: {
          include: {
            tag: true,
          },
        },
        brand: true,
        suppliers: true,
      },
    });

    if (!product) {
      throw new NotFoundException(
        `Product with identifier '${idOrSlug}' not found`,
      );
    }

    // ============================
    // Unique Product View (IP Based)
    // ============================

    const existingView = await this.prisma.productView.findUnique({
      where: {
        product_id_ip_address: {
          product_id: product.id,
          ip_address: ip,
        },
      },
    });

    if (!existingView) {
      await this.prisma.productView.create({
        data: {
          product_id: product.id,
          ip_address: ip,
        },
      });

      await this.prisma.products.update({
        where: {
          id: product.id,
        },
        data: {
          view_count: {
            increment: 1,
          },
        },
      });

      product.view_count += 1;
    }

    // ============================
    // Total Sold
    // ============================

    const sold = await this.prisma.orderItems.aggregate({
      where: {
        product_id: product.id,
        order: {
          status: "DELIVERED",
        },
      },
      _sum: {
        quantity: true,
      },
    });

    // ============================
    // Active Campaign Discount Check
    // ============================
    const discountMap = (await this.campaignsService.getDiscountMapForProducts([
      product.id,
    ])) as Map<string, CampaignDiscount>;
    const campaignDiscount = discountMap.get(product.id);
    const sellPrice = Number(product.sell_price);
    const finalPrice = campaignDiscount
      ? this.campaignsService.calculateFinalPrice(sellPrice, campaignDiscount)
      : sellPrice;

    const categoryIds =
      product.product_categories && product.product_categories.length > 0
        ? product.product_categories.map((pc) => pc.category_id)
        : product.category_id
          ? [product.category_id]
          : [];

    const categoriesList =
      product.product_categories && product.product_categories.length > 0
        ? product.product_categories.map((pc) => pc.category)
        : product.category
          ? [product.category]
          : [];

    return {
      ...product,
      category_ids: categoryIds,
      categories: categoriesList,
      total_sold: sold._sum.quantity ?? 0,
      campaign_discount: campaignDiscount || null,
      final_price: finalPrice,
    };
  }

  // Get real images for admin zip download
  async getRealImagesForDownload(idOrSlug: string) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrSlug,
      );

    const product = await this.prisma.products.findUnique({
      where: isUuid ? { id: idOrSlug } : { slug: idOrSlug },
      select: {
        id: true,
        name: true,
        slug: true,
        real_images: true,
      },
    });

    if (!product) {
      throw new NotFoundException(
        `Product with identifier '${idOrSlug}' not found`,
      );
    }

    const realImages = Array.isArray(product.real_images)
      ? (product.real_images as string[])
      : [];

    return { product, realImages };
  }

  // search and filter
  async search(dto: SearchProductDto) {
    const {
      search,
      category_id,
      brand_id,
      tag,
      tag_id,
      tag_slug,
      min_price,
      max_price,
      sort,
      page = 1,
      limit = 12,
    } = dto;

    const cacheKey = `products:search:${JSON.stringify(dto)}`;
    try {
      const cached = await this.cacheManager.get(cacheKey);
      if (cached) return cached;
    } catch {
      // Redis fallback
    }

    const skip = (page - 1) * limit;

    // 1. Build Filter (Publicly visible products only)
    const where: Prisma.ProductsWhereInput = {
      status: { in: ["PUBLISHED", "OUT_OF_STOCK"] },
    };

    // Keyword search — matches name, slug, sku, barcode, meta_tags, tags, category, brand
    if (search) {
      where.AND = [buildProductSearchCondition(search)];
    }

    // Relations filters
    const searchCatIds = Array.from(
      new Set([
        ...(category_id ? category_id.split(",") : []),
        ...(dto.category_ids ? dto.category_ids.split(",") : []),
      ]),
    )
      .map((s) => s.trim())
      .filter(Boolean);

    if (searchCatIds.length > 0) {
      where.OR = [
        { category_id: { in: searchCatIds } },
        { product_categories: { some: { category_id: { in: searchCatIds } } } },
      ];
    }
    if (brand_id) where.brand_id = brand_id;

    // Direct tag filters
    if (tag_id) {
      where.product_tags = { some: { tag_id } };
    } else if (tag_slug) {
      where.product_tags = {
        some: { tag: { slug: { equals: tag_slug, mode: "insensitive" } } },
      };
    } else if (tag) {
      where.product_tags = {
        some: {
          tag: {
            OR: [
              { slug: { equals: tag, mode: "insensitive" } },
              { name: { equals: tag, mode: "insensitive" } },
            ],
          },
        },
      };
    }

    // Price Range filter
    if (min_price !== undefined || max_price !== undefined) {
      where.sell_price = {
        gte: min_price ?? 0,
        lte: max_price ?? 9999999,
      };
    }

    // 2. Dynamic Sorting Logic (Updated for UI)
    let orderBy:
      | Prisma.ProductsOrderByWithRelationInput
      | Prisma.ProductsOrderByWithRelationInput[];

    switch (sort) {
      case ProductSort.POPULARITY:
        // Sort by highest rating first, then by most reviews
        orderBy = [{ avg_rating: "desc" }, { total_reviews: "desc" }];
        break;

      case ProductSort.NEWEST:
        // Sort by date created
        orderBy = { created_at: "desc" };
        break;

      case ProductSort.TRENDING:
        // Sort by Admin priority first, then by newest
        orderBy = [{ priority: "desc" }, { created_at: "desc" }];
        break;

      case ProductSort.PRICE_LOW:
        orderBy = { sell_price: "asc" };
        break;

      case ProductSort.PRICE_HIGH:
        orderBy = { sell_price: "desc" };
        break;

      default:
        // Default fallback
        orderBy = { created_at: "desc" };
    }

    // 3. Database Query Execution
    const [total, products] = await this.prisma.$transaction([
      this.prisma.products.count({ where }),
      this.prisma.products.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: {
          brand: { select: { name: true, logo_url: true } },
          category: { select: { id: true, name: true, slug: true } },
          product_categories: {
            include: {
              category: { select: { id: true, name: true, slug: true } },
            },
          },
          _count: { select: { reviews: true } },
          reviews: { select: { rating: true } },
          variants: true,
          product_tags: { include: { tag: true } },
        },
      }),
    ]);

    // 4. Map results to include Ratings & Discount Logic
    const productIds = products.map((p) => p.id);
    const discountMap = (await this.campaignsService.getDiscountMapForProducts(
      productIds,
    )) as Map<string, CampaignDiscount>;

    const mappedProducts = products.map((p) => {
      const totalReviews = p._count.reviews;
      const avgRating =
        totalReviews > 0
          ? p.reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews
          : 0;
      const variantPrices =
        p.variants && p.variants.length > 0
          ? p.variants
              .map((v) => Number(v.price))
              .filter((price) => !isNaN(price) && price > 0)
          : [];
      const lowestVariantPrice =
        variantPrices.length > 0 ? Math.min(...variantPrices) : 0;

      // Optional: Calculate Discount Label
      const regularPrice = Number(p.regular_price);
      const sellPrice =
        Number(p.sell_price) > 0 ? Number(p.sell_price) : lowestVariantPrice;
      const discount =
        regularPrice > 0 && regularPrice > sellPrice && sellPrice > 0
          ? Math.round(((regularPrice - sellPrice) / regularPrice) * 100)
          : 0;

      const campaignDiscount = discountMap.get(p.id);

      return {
        ...p,
        sell_price: sellPrice,
        avg_rating: avgRating.toFixed(1),
        total_reviews: totalReviews,
        discount_tag: discount > 0 ? `${discount}% OFF` : null,
        campaign_discount: campaignDiscount || null,
        final_price: campaignDiscount
          ? this.campaignsService.calculateFinalPrice(
              sellPrice,
              campaignDiscount,
            )
          : sellPrice,
        reviews: undefined,
        _count: undefined,
      };
    });

    const result = {
      data: mappedProducts,
      pagination: {
        total_items: total,
        current_page: Number(page),
        per_page: Number(limit),
        total_pages: Math.ceil(total / limit),
      },
    };

    try {
      await this.cacheManager.set(cacheKey, result, 60 * 1000);
    } catch {
      // Redis fallback
    }

    return result;
  }

  private resolvePricing(p: {
    regular_price: Prisma.Decimal;
    sell_price: Prisma.Decimal;
    variants?: { price: Prisma.Decimal }[];
  }) {
    const variantPrices = (p.variants ?? [])
      .map((v) => Number(v.price))
      .filter((price) => !isNaN(price) && price > 0);
    const lowestVariantPrice =
      variantPrices.length > 0 ? Math.min(...variantPrices) : 0;

    const regular = Number(p.regular_price);
    const sellPrice =
      Number(p.sell_price) > 0 ? Number(p.sell_price) : lowestVariantPrice;

    const discount_percent =
      regular > 0 && sellPrice > 0 && sellPrice < regular
        ? Math.round(((regular - sellPrice) / regular) * 100)
        : 0;

    return { sellPrice, discount_percent };
  }
  // related product
  async getRelatedProducts(productId: string, limit: number = 4) {
    const product = await this.prisma.products.findUnique({
      where: { id: productId },
      select: {
        category_id: true,
        brand_id: true,
        product_categories: { select: { category_id: true } },
      },
    });

    if (!product) {
      throw new NotFoundException("Product not found");
    }

    const allCatIds = Array.from(
      new Set([
        ...(product.category_id ? [product.category_id] : []),
        ...(product.product_categories?.map((pc) => pc.category_id) || []),
      ]),
    ).filter(Boolean);

    const relatedOr: Prisma.ProductsWhereInput[] = [];
    if (allCatIds.length > 0) {
      relatedOr.push(
        { category_id: { in: allCatIds } },
        { product_categories: { some: { category_id: { in: allCatIds } } } },
      );
    }
    if (product.brand_id) {
      relatedOr.push({ brand_id: product.brand_id });
    }

    // related product query
    const relatedProducts = await this.prisma.products.findMany({
      where: {
        ...(relatedOr.length > 0 ? { OR: relatedOr } : {}),
        AND: [{ id: { not: productId } }, { status: "PUBLISHED" }],
      },
      take: limit,
      include: {
        brand: { select: { name: true, logo_url: true } },
        variants: true,
      },
      orderBy: {
        created_at: "desc",
      },
    });

    // main sell_price 0 হলে variants এর মধ্যে সর্বনিম্ন price fallback হিসেবে ব্যবহার করা (search() এর মতো একই লজিক)
    const productIds = relatedProducts.map((p) => p.id);
    const discountMap = (await this.campaignsService.getDiscountMapForProducts(
      productIds,
    )) as Map<string, CampaignDiscount>;
    const mappedRelatedProducts = relatedProducts.map((p) => {
      const { sellPrice, discount_percent } = this.resolvePricing(p);
      const campaignDiscount = discountMap.get(p.id);

      return {
        ...p,
        sell_price: sellPrice,
        discount_percent,
        discount_tag: discount_percent > 0 ? `${discount_percent}% OFF` : null,
        campaign_discount: campaignDiscount || null,
        final_price: campaignDiscount
          ? this.campaignsService.calculateFinalPrice(
              sellPrice,
              campaignDiscount,
            )
          : sellPrice,
      };
    });

    return mappedRelatedProducts;
  }

  // recent view product
  async getRecentlyViewed(ip: string, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;
    const [totalItems, views] = await this.prisma.$transaction([
      this.prisma.productView.count({
        where: { ip_address: ip },
      }),
      this.prisma.productView.findMany({
        where: { ip_address: ip },
        orderBy: { created_at: "desc" },
        skip: skip,
        take: limit,
        include: {
          product: {
            include: {
              brand: { select: { name: true, logo_url: true } },
              variants: true,
            },
          },
        },
      }),
    ]);

    // main sell_price 0 হলে variants এর মধ্যে সর্বনিম্ন price fallback হিসেবে ব্যবহার করা (search() / getRelatedProducts() এর মতো একই লজিক)
    const productIds = views.filter((v) => v.product).map((v) => v.product.id);
    const discountMap = (await this.campaignsService.getDiscountMapForProducts(
      productIds,
    )) as Map<string, CampaignDiscount>;

    const data = views
      .filter((v) => v.product)
      .map((v) => {
        const p = v.product;
        const { sellPrice, discount_percent } = this.resolvePricing(p);
        const campaignDiscount = discountMap.get(p.id);

        return {
          ...p,
          sell_price: sellPrice,
          discount_percent,
          discount_tag:
            discount_percent > 0 ? `${discount_percent}% OFF` : null,
          campaign_discount: campaignDiscount || null,
          final_price: campaignDiscount
            ? this.campaignsService.calculateFinalPrice(
                sellPrice,
                campaignDiscount,
              )
            : sellPrice,
          last_viewed_at: v.created_at,
        };
      });

    return {
      data,
      meta: {
        totalItems,
        itemCount: data.length,
        itemsPerPage: limit,
        totalPages: Math.ceil(totalItems / limit),
        currentPage: page,
      },
    };
  }
}
