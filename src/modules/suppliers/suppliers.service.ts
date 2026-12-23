import {
  Injectable,
  ConflictException,
  NotFoundException,
  Inject,
} from "@nestjs/common";
import { Prisma, ProductStatus } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import { SupplierQueryDto } from "./dto/supplier-query.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";
import {
  BulkDeleteSupplierDto,
  UpdateSupplierPositionsDto,
} from "./dto/bulk-supplier.dto";

// Define a structural interface for the Redis store to satisfy strict ESLint rules
interface RedisCacheStore {
  store?: {
    client?: {
      keys?: (pattern: string) => Promise<string[]>;
    };
  };
  stores?: Array<{
    client?: {
      keys?: (pattern: string) => Promise<string[]>;
    };
  }>;
}

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    // Inject the Redis Cache Manager safely
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  /**
   * Helper method to clear all cache keys belonging to the suppliers module.
   * Fully type-safe and compatible with cache-manager v5+ and redis-yet.
   */
  private async clearSuppliersCache() {
    try {
      // Cast safely to unknown first, then to our expected structure to bypass unsafe-any rules
      const manager = this.cacheManager as unknown as RedisCacheStore;
      const store = manager.stores?.[0] || manager.store;
      const redisClient = store?.client;

      if (redisClient && typeof redisClient.keys === "function") {
        const keys: string[] = await redisClient.keys("suppliers:*");
        if (keys && keys.length > 0) {
          for (const key of keys) {
            await this.cacheManager.del(key);
          }
        }
      } else {
        const commonKeys = ["suppliers:list:page_1:limit_10:search_:status_"];
        for (const key of commonKeys) {
          await this.cacheManager.del(key);
        }
      }
    } catch (error) {
      console.error("Redis supplier cache clear error:", error);
    }
  }

  // 1. Create a new supplier
  async create(dto: CreateSupplierDto) {
    const existingSupplier = await this.prisma.suppliers.findUnique({
      where: { slug: dto.slug },
    });

    if (existingSupplier) {
      throw new ConflictException("Supplier slug must be unique!");
    }

    const newSupplier = await this.prisma.suppliers.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        image_url: dto.image_url ?? null,
        priority: dto.priority ?? 100,
        status: dto.status ?? "active",
        phone: dto.phone ?? null,
        email: dto.email ?? null,
        address: dto.address ?? null,
      },
    });

    // Invalidate cache because new data was added
    await this.clearSuppliersCache();
    return newSupplier;
  }

  // Get All Suppliers with Pagination, Filter & Search (Redis Caching)
  async findAll(query: SupplierQueryDto) {
    const { page = 1, limit = 10, search, status } = query;
    const skip = (page - 1) * limit;

    // Generate a unique cache key based on query parameters
    const cacheKey = `suppliers:list:page_${page}:limit_${limit}:search_${search ?? ""}:status_${status ?? ""}`;

    // Check Redis cache first
    const cachedData = await this.cacheManager.get(cacheKey);
    if (cachedData) {
      return cachedData; // Return directly if hit found in cache
    }

    const where: Prisma.SuppliersWhereInput = {};

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }

    if (status) {
      where.status = status;
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.suppliers.count({ where }),
      this.prisma.suppliers.findMany({
        where,
        skip,
        take: limit,
        orderBy: { priority: "desc" },
        include: {
          _count: {
            select: { products: true },
          },
        },
      }),
    ]);

    const result = {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data,
    };

    // Store the database result into Redis for 5 minutes
    await this.cacheManager.set(cacheKey, result, 5 * 60 * 1000);
    return result;
  }

  // 3. Get Single Supplier by ID or Slug

  async findOne(idOrSlug: string, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;

    // 1. Identify if it's UUID or Slug
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrSlug,
      );

    // 2. Visible product statuses for customers
    const activeStatuses: ProductStatus[] = ["PUBLISHED", "OUT_OF_STOCK"];

    // 3. Find the Supplier
    const supplier = await this.prisma.suppliers.findUnique({
      where: isUuid ? { id: idOrSlug } : { slug: idOrSlug },
    });

    // If the supplier doesn't exist or is not active, throw 404
    if (!supplier || supplier.status !== "active") {
      throw new NotFoundException(
        `Supplier '${idOrSlug}' not found or inactive`,
      );
    }

    // 4. Count only the visible products for this supplier
    // Since it's Many-to-Many, we use the 'some' filter
    const totalItems = await this.prisma.products.count({
      where: {
        suppliers: { some: { id: supplier.id } },
        status: { in: activeStatuses },
      },
    });

    // 5. Fetch paginated visible products
    const products = await this.prisma.products.findMany({
      where: {
        suppliers: { some: { id: supplier.id } },
        status: { in: activeStatuses },
      },
      include: {
        brand: { select: { name: true } },
        _count: { select: { reviews: true } },
        reviews: { select: { rating: true } },
      },
      skip: skip,
      take: limit,
      orderBy: { created_at: "desc" },
    });

    // 6. Map products to include Average Rating and Review Count
    const mappedProducts = products.map((p) => {
      const totalReviews = p._count.reviews;
      const avgRating =
        totalReviews > 0
          ? p.reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews
          : 0;

      return {
        ...p,
        avg_rating: avgRating.toFixed(1),
        total_reviews: totalReviews,
        reviews: undefined, // Hide raw data
        _count: undefined, // Hide Prisma count
      };
    });

    return {
      ...supplier,
      pagination: {
        total_items: totalItems,
        current_page: page,
        per_page: limit,
        total_pages: Math.ceil(totalItems / limit),
      },
      products: mappedProducts,
    };
  }

  // 4. Update Supplier
  async update(id: string, dto: UpdateSupplierDto) {
    await this.findOne(id);

    if (dto.slug) {
      const existingSlug = await this.prisma.suppliers.findFirst({
        where: { slug: dto.slug, NOT: { id } },
      });
      if (existingSlug) {
        throw new ConflictException(
          "Supplier slug is already in use by another supplier!",
        );
      }
    }

    const updatedSupplier = await this.prisma.suppliers.update({
      where: { id },
      data: dto,
    });

    // Invalidate cache because data changed
    await this.clearSuppliersCache();
    return updatedSupplier;
  }

  // 5. Bulk Update Positions/Priority (For Table Drag & Drop)
  async updatePositions(dto: UpdateSupplierPositionsDto) {
    const updates = dto.positions.map((item) =>
      this.prisma.suppliers.update({
        where: { id: item.id },
        data: { priority: item.position },
      }),
    );

    await this.prisma.$transaction(updates);

    // Invalidate cache because positioning updated
    await this.clearSuppliersCache();
    return {
      success: true,
      message: "Supplier priorities updated successfully!",
    };
  }

  // 6. Bulk Delete Suppliers
  async bulkDelete(dto: BulkDeleteSupplierDto) {
    await this.prisma.suppliers.deleteMany({
      where: {
        id: { in: dto.ids },
      },
    });

    // Invalidate cache on deletion
    await this.clearSuppliersCache();
    return {
      success: true,
      message: "Selected suppliers deleted successfully!",
    };
  }

  // 7. Single Delete Supplier
  async remove(id: string) {
    const supplier = await this.findOne(id);

    await this.prisma.suppliers.delete({
      where: { id },
    });

    // Invalidate cache on deletion
    await this.clearSuppliersCache();
    return {
      success: true,
      message: `Supplier '${supplier.name}' deleted successfully!`,
    };
  }
}
