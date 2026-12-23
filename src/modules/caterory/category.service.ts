import {
  Injectable,
  ConflictException,
  NotFoundException,
  Inject,
} from "@nestjs/common";
import { Prisma, ProductStatus } from "@prisma/client";
import { StatusType } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";
import { CategoryQueryDto } from "./dto/category-query.dto";
import { UpdateCategoryPositionsDto } from "./dto/update-category-positions.dto";
import { UpdateCategoryProductPositionsDto } from "./dto/category-products.dto";
import { BulkDeleteCategoryDto } from "./dto/bulk-delete-category.dto";
@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    // Inject the Redis Cache Manager safely
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  /**
   * Fully type-safe and compatible with cache-manager v5+ and redis-yet.
   */
  private readonly CACHE_VERSION_KEY = "categories:cache_version";

  private async getCacheVersion(): Promise<number> {
    const version = await this.cacheManager.get<number>(this.CACHE_VERSION_KEY);
    return version ?? 1;
  }

  private async clearCategoriesCache() {
    try {
      const current = await this.getCacheVersion();
      await this.cacheManager.set(
        this.CACHE_VERSION_KEY,
        current + 1,
        30 * 24 * 60 * 60 * 1000,
      );
    } catch (error) {
      console.error("Redis cache clear error:", error);
    }
  }

  // 1. Create a new category
  async create(dto: CreateCategoryDto) {
    const existingCategory = await this.prisma.categories.findUnique({
      where: { slug: dto.slug },
    });

    if (existingCategory) {
      throw new ConflictException("Category slug must be unique!");
    }

    const shouldBlankImages = !!dto.parent_id;

    const data: Prisma.categoriesCreateInput = {
      name: dto.name,
      slug: dto.slug,
      description: dto.description ?? null,
      image_url: shouldBlankImages ? null : (dto.image_url ?? null),
      background_image_url: shouldBlankImages
        ? null
        : (dto.background_image_url ?? null),
      priority: dto.priority ?? 0,
      status: dto.status ?? "active",
      discount: dto.discount ?? 0,
      merchant_commission: dto.merchant_commission ?? 0,
      parent: dto.parent_id ? { connect: { id: dto.parent_id } } : undefined,
      meta_title: dto.meta_title ?? null,
      meta_tags: dto.meta_tags ?? null,
      meta_description: dto.meta_description ?? null,
    };

    const newCategory = await this.prisma.categories.create({ data });

    // Invalidate cache because new data was added
    await this.clearCategoriesCache();
    return newCategory;
  }

  // 2. Get full category tree (Nested layout) - Redis Optimized
  async findAllTree(page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;
    const version = await this.getCacheVersion();
    const cacheKey = `categories:v${version}:tree:page:${page}:limit:${limit}`;

    // Check Redis cache firstcacheKey
    const cachedTree = await this.cacheManager.get(cacheKey);
    if (cachedTree) {
      return cachedTree;
    }
    const activeFilter = { status: StatusType.active };

    // Fetch paginated root categories and total count in parallel
    const [treeData, totalItems] = await Promise.all([
      this.prisma.categories.findMany({
        where: { parent_id: null, ...activeFilter },
        orderBy: { priority: "desc" },
        skip: skip,
        take: limit,
        include: {
          children: {
            where: activeFilter,
            orderBy: { priority: "desc" },
            include: {
              children: {
                where: activeFilter,
                orderBy: { priority: "desc" },
              },
            },
          },
          _count: {
            select: { products: true },
          },
        },
      }),
      this.prisma.categories.count({
        where: { parent_id: null, ...activeFilter },
      }),
    ]);

    const response = {
      data: treeData,
      pagination: {
        total_items: totalItems,
        current_page: page,
        per_page: limit,
        total_pages: Math.ceil(totalItems / limit),
      },
    };

    // Store the formatted result into Redis for 10 minutes
    await this.cacheManager.set(cacheKey, response, 10 * 60 * 1000);

    return response;
  }
  // 3. Flat Category List with Search, Filter & Pagination
  private async getAllChildIds(categoryId: string): Promise<string[]> {
    const children = await this.prisma.categories.findMany({
      where: { parent_id: categoryId },
      select: { id: true },
    });

    const childIds = children.map((c) => c.id);
    const descendantIds = await Promise.all(
      childIds.map((id) => this.getAllChildIds(id)),
    );

    return childIds.concat(...descendantIds);
  }

  async findAll(query: CategoryQueryDto) {
    const { page = 1, limit = 10, search, status } = query;
    const skip = (page - 1) * limit;

    const version = await this.getCacheVersion();
    const cacheKey = `categories:v${version}:list:page_${page}:limit_${limit}:search_${search ?? ""}:status_${status ?? ""}`;
    const cachedList = await this.cacheManager.get(cacheKey);
    if (cachedList) return cachedList;

    const where: Prisma.categoriesWhereInput = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }
    if (status) where.status = status;

    const [total, categories] = await this.prisma.$transaction([
      this.prisma.categories.count({ where }),
      this.prisma.categories.findMany({
        where,
        skip,
        take: limit,
        orderBy: { priority: "desc" },
        include: {
          parent: true,
          _count: { select: { products: true, product_categories: true } },
        },
      }),
    ]);
    const data = await Promise.all(
      categories.map(async (category) => {
        const childIds = await this.getAllChildIds(category.id);
        const targetCategoryIds = [category.id, ...childIds];

        const totalProductCount = await this.prisma.products.count({
          where: {
            OR: [
              { category_id: { in: targetCategoryIds } },
              {
                product_categories: {
                  some: { category_id: { in: targetCategoryIds } },
                },
              },
            ],
          },
        });

        return {
          ...category,
          total_recursive_products: totalProductCount,
        };
      }),
    );

    const result = {
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      data,
    };

    await this.cacheManager.set(cacheKey, result, 5 * 60 * 1000);
    return result;
  }
  // 4. Get single category
  async findOne(idOrSlug: string, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;

    // Check if input is UUID
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrSlug,
      );

    // Visible product statuses
    const visibleStatuses: ProductStatus[] = ["PUBLISHED", "OUT_OF_STOCK"];

    // Dynamic where condition
    const where = isUuid ? { id: idOrSlug } : { slug: idOrSlug };

    // Fetch category
    const category = await this.prisma.categories.findUnique({
      where,
      include: {
        parent: true,
        children: true,
      },
    });

    if (!category) {
      throw new NotFoundException(
        `Category with ${isUuid ? "ID" : "slug"} "${idOrSlug}" not found`,
      );
    }

    const productWhere: Prisma.ProductsWhereInput = {
      OR: [
        { category_id: category.id },
        { product_categories: { some: { category_id: category.id } } },
      ],
      status: {
        in: visibleStatuses,
      },
    };

    // Count products & Fetch paginated products
    const [totalItems, products] = await this.prisma.$transaction([
      this.prisma.products.count({ where: productWhere }),
      this.prisma.products.findMany({
        where: productWhere,
        skip,
        take: limit,
        orderBy: {
          priority: "desc",
        },
        include: {
          _count: {
            select: {
              reviews: true,
            },
          },
          reviews: {
            select: {
              rating: true,
            },
          },
          brand: {
            select: {
              name: true,
            },
          },
        },
      }),
    ]);

    // Calculate ratings
    const mappedProducts = products.map((p) => {
      const totalReviews = p._count.reviews;

      const avgRating =
        totalReviews > 0
          ? p.reviews.reduce((sum, review) => sum + review.rating, 0) /
            totalReviews
          : 0;

      return {
        ...p,
        avg_rating: Number(avgRating.toFixed(1)),
        total_reviews: totalReviews,
        reviews: undefined,
        _count: undefined,
      };
    });

    return {
      ...category,
      products: mappedProducts,
      pagination: {
        total_items: totalItems,
        current_page: page,
        per_page: limit,
        total_pages: Math.ceil(totalItems / limit),
      },
    };
  }

  // 5. Update category
  async update(id: string, dto: UpdateCategoryDto) {
    const category = await this.findOne(id);

    const targetParentId =
      dto.parent_id !== undefined ? dto.parent_id : category.parent_id;
    const shouldBlankImages = !!targetParentId;

    const { parent_id, ...restDto } = dto;

    const data: Prisma.categoriesUpdateInput = {
      ...restDto,
    };

    if (shouldBlankImages) {
      data.image_url = null;
      data.background_image_url = null;
    } else {
      if (dto.image_url !== undefined) {
        data.image_url = dto.image_url;
      }
      if (dto.background_image_url !== undefined) {
        data.background_image_url = dto.background_image_url;
      }
    }

    if (parent_id !== undefined) {
      if (parent_id === null) {
        data.parent = { disconnect: true };
      } else {
        data.parent = { connect: { id: parent_id } };
      }
    }

    const updatedCategory = await this.prisma.categories.update({
      where: { id },
      data,
    });

    await this.clearCategoriesCache();
    return updatedCategory;
  }

  // 6. Bulk Update Positions
  async updatePositions(dto: UpdateCategoryPositionsDto) {
    const updates = dto.priority.map((item) =>
      this.prisma.categories.update({
        where: { id: item.id },
        data: { priority: item.priority },
      }),
    );

    await this.prisma.$transaction(updates);

    // Invalidate cache because UI positioning updated
    await this.clearCategoriesCache();
    return {
      success: true,
      message: "Category positions updated successfully!",
    };
  }

  // 7. Bulk Delete Categories
  async bulkDelete(dto: BulkDeleteCategoryDto) {
    await this.prisma.categories.deleteMany({
      where: { id: { in: dto.ids } },
    });

    // Invalidate cache on deletion
    await this.clearCategoriesCache();
    return {
      success: true,
      message: "Selected categories deleted successfully!",
    };
  }

  // 8. Single Delete Category
  async remove(id: string) {
    const category = await this.findOne(id);
    await this.prisma.categories.delete({
      where: { id },
    });

    // Invalidate cache on deletion
    await this.clearCategoriesCache();
    return {
      success: true,
      message: `Category '${category.name}' and its cascading sub-categories deleted successfully!`,
    };
  }

  // 9. View Category Products with pagination, search, and show all options (Admin & Public)
  async getCategoryProducts(
    categoryId: string,
    query: { page?: number; limit?: number; search?: string; all?: boolean },
  ) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        categoryId,
      );
    const category = await this.prisma.categories.findUnique({
      where: isUuid ? { id: categoryId } : { slug: categoryId },
    });
    if (!category) throw new NotFoundException("Category not found");

    const where: Prisma.ProductsWhereInput = {
      OR: [
        { category_id: category.id },
        { product_categories: { some: { category_id: category.id } } },
      ],
    };

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.AND = [
        {
          OR: [
            { name: { contains: term, mode: "insensitive" } },
            { slug: { contains: term, mode: "insensitive" } },
            { sku: { contains: term, mode: "insensitive" } },
          ],
        },
      ];
    }

    const total = await this.prisma.products.count({ where });

    const page = query.page && query.page > 0 ? query.page : 1;
    const isAll = !!query.all;
    const limit = isAll
      ? 5000
      : query.limit && query.limit > 0
        ? query.limit
        : 20;
    const skip = isAll ? 0 : (page - 1) * limit;

    const products = await this.prisma.products.findMany({
      where,
      include: {
        category: { select: { id: true, name: true, slug: true } },
        brand: { select: { id: true, name: true } },
        product_categories: {
          where: { category_id: category.id },
          select: { position: true },
        },
      },
      orderBy: [{ priority: "desc" }, { created_at: "desc" }],
      skip,
      take: limit,
    });

    const data = products.map((product, idx) => {
      const customPos = product.product_categories?.[0]?.position;
      return {
        id: product.id,
        name: product.name,
        slug: product.slug,
        sku: product.sku,
        images: product.images,
        sell_price: product.sell_price,
        regular_price: product.regular_price,
        quantity: product.quantity,
        status: product.status,
        priority: product.priority,
        position:
          customPos !== undefined && customPos !== 0 ? customPos : idx + 1,
        category: product.category,
        brand: product.brand,
      };
    });

    return {
      category: { id: category.id, name: category.name, slug: category.slug },
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  // 10. Add products to Category
  async addProductsToCategory(categoryId: string, productIds: string[]) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        categoryId,
      );
    const category = await this.prisma.categories.findUnique({
      where: isUuid ? { id: categoryId } : { slug: categoryId },
    });
    if (!category) throw new NotFoundException("Category not found");

    const currentMax = await this.prisma.productCategories.aggregate({
      where: { category_id: category.id },
      _max: { position: true },
    });
    let nextPos = (currentMax._max.position ?? 0) + 1;

    const existing = await this.prisma.productCategories.findMany({
      where: { category_id: category.id, product_id: { in: productIds } },
      select: { product_id: true },
    });
    const existingSet = new Set(existing.map((e) => e.product_id));
    const toAdd = productIds.filter((pid) => !existingSet.has(pid));

    if (toAdd.length > 0) {
      await this.prisma.productCategories.createMany({
        data: toAdd.map((pid) => ({
          category_id: category.id,
          product_id: pid,
          position: nextPos++,
        })),
        skipDuplicates: true,
      });

      // If any of the products do not have a primary category_id set, assign this category
      await this.prisma.products.updateMany({
        where: { id: { in: toAdd }, category_id: null },
        data: { category_id: category.id },
      });
    }

    await this.clearCategoriesCache();
    try {
      if (typeof (this.cacheManager as any).clear === "function") {
        await (this.cacheManager as any).clear();
      }
    } catch {}

    return {
      success: true,
      added: toAdd.length,
      message: `Added ${toAdd.length} products to category`,
    };
  }

  // 11. Remove single product from Category
  async removeProductFromCategory(categoryId: string, productId: string) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        categoryId,
      );
    const category = await this.prisma.categories.findUnique({
      where: isUuid ? { id: categoryId } : { slug: categoryId },
    });
    if (!category) throw new NotFoundException("Category not found");

    await this.prisma.productCategories.deleteMany({
      where: { category_id: category.id, product_id: productId },
    });

    // Check if the product's primary category_id was this category
    const product = await this.prisma.products.findUnique({
      where: { id: productId },
      select: { category_id: true },
    });

    if (product && product.category_id === category.id) {
      // Find remaining category from product_categories if any
      const remaining = await this.prisma.productCategories.findFirst({
        where: { product_id: productId },
        orderBy: { position: "asc" },
      });
      await this.prisma.products.update({
        where: { id: productId },
        data: { category_id: remaining ? remaining.category_id : null },
      });
    }

    await this.clearCategoriesCache();
    try {
      if (typeof (this.cacheManager as any).clear === "function") {
        await (this.cacheManager as any).clear();
      }
    } catch {}

    return { success: true, message: "Product removed from category" };
  }

  // 12. Reorder Category's products (Drag & Drop)
  async updateProductPositions(
    categoryId: string,
    dto: UpdateCategoryProductPositionsDto,
  ) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        categoryId,
      );
    const category = await this.prisma.categories.findUnique({
      where: isUuid ? { id: categoryId } : { slug: categoryId },
    });
    if (!category) throw new NotFoundException("Category not found");

    if (dto.positions && dto.positions.length > 0) {
      await this.prisma.$transaction(
        dto.positions.map((item) =>
          this.prisma.productCategories.upsert({
            where: {
              product_id_category_id: {
                product_id: item.product_id,
                category_id: category.id,
              },
            },
            create: {
              product_id: item.product_id,
              category_id: category.id,
              position: item.position,
            },
            update: { position: item.position },
          }),
        ),
      );
    } else if (dto.product_ids && dto.product_ids.length > 0) {
      await this.prisma.$transaction(
        dto.product_ids.map((productId, idx) =>
          this.prisma.productCategories.upsert({
            where: {
              product_id_category_id: {
                product_id: productId,
                category_id: category.id,
              },
            },
            create: {
              product_id: productId,
              category_id: category.id,
              position: idx + 1,
            },
            update: { position: idx + 1 },
          }),
        ),
      );
    }

    await this.clearCategoriesCache();
    try {
      if (typeof (this.cacheManager as any).clear === "function") {
        await (this.cacheManager as any).clear();
      }
    } catch {}

    return {
      success: true,
      message: "Category product positions updated successfully",
    };
  }
}
