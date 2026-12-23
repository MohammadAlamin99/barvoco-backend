/* eslint-disable @typescript-eslint/no-unsafe-argument */
import {
  Injectable,
  ConflictException,
  NotFoundException,
  Inject,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateBrandDto } from "./dto/create-brand.dto";
import { UpdateBrandDto } from "./dto/update-brand.dto";
import { BrandQueryDto } from "./dto/brand-query.dto";
import { BulkDeleteBrandDto } from "./dto/bulk-delete-brand.dto";
import { UpdateBrandPositionsDto } from "./dto/update-brand-positions.dto";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { Prisma } from "@prisma/client";

@Injectable()
export class BrandsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  /**
   * Invalidates all cached brand data to maintain consistency.
   * Handles diverse cache-manager store patterns safely without runtime exceptions or lint warnings.
   */
  private async invalidateBrandCache(): Promise<void> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const manager = this.cacheManager as any; // Cast to any to access internal store

      // If your store is Redis, it often exposes a 'keys' method
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      if (manager.store && typeof manager.store.keys === "function") {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call
        const keys = await manager.store.keys("brands:*");
        for (const key of keys) {
          await this.cacheManager.del(key);
        }
      }
    } catch (error) {
      console.error("Failed to invalidate brand cache:", error);
    }
  }

  /**
   * Creates a new brand record.
   * Ensures uniqueness of both brand name and slug fields.
   */
  async create(dto: CreateBrandDto) {
    const existingBrand = await this.prisma.brands.findFirst({
      where: {
        OR: [{ name: dto.name }, { slug: dto.slug }],
      },
    });

    if (existingBrand) {
      throw new ConflictException("Brand name or slug must be unique!");
    }

    const data: Prisma.BrandsCreateInput = {
      name: dto.name,
      slug: dto.slug,
      logo_url: dto.logo_url ?? null,
      priority: dto.priority ?? 0,
      status: dto.status ?? "active",
      meta_title: dto.meta_title ?? null,
      meta_tags: dto.meta_tags ?? null,
      meta_description: dto.meta_description ?? null,
    };

    const brand = await this.prisma.brands.create({ data });
    await this.invalidateBrandCache();
    return brand;
  }

  /**
   * Retrieves all brands supporting full-text search, custom pagination, and sorting.
   * Utilizes performance-optimized Redis layer caching.
   */
  async findAll(query: BrandQueryDto) {
    const { page = 1, limit = 10, status, search } = query;
    const skip = (page - 1) * limit;

    // 🚀 TEMPORARILY DISABLED CACHE TO TEST PERSISTENCE
    // const cacheKey = `brands:page:${page}:limit:${limit}:search:${search || 'none'}:status:${status || 'all'}`;
    // const cachedData = await this.cacheManager.get(cacheKey);
    // if (cachedData) return cachedData;

    // Build Prisma Where Filter
    const where: Prisma.BrandsWhereInput = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }
    if (status) {
      where.status = status;
    }

    // Database Transaction
    const [data, total] = await this.prisma.$transaction([
      this.prisma.brands.findMany({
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
      this.prisma.brands.count({ where }),
    ]);

    // Prepare Result
    const result = {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data,
    };

    // 🚀 TEMPORARILY DISABLED CACHE SET
    // await this.cacheManager.set(cacheKey, result, 300000);

    return result; // 'result' is now defined in this scope
  }

  // active brand for store front
  async findAllActive(query: BrandQueryDto) {
    const { page = 1, limit = 10, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.BrandsWhereInput = {
      status: "active",
    };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.brands.findMany({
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
      this.prisma.brands.count({ where }),
    ]);

    return {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data,
    };
  }
  /**
   * Retrieves a single brand entity by its unique ID.
   */
  async findOne(id: string) {
    const brand = await this.prisma.brands.findUnique({
      where: { id },
    });

    if (!brand) {
      throw new NotFoundException(`Brand with ID "${id}" not found`);
    }

    return brand;
  }

  /**
   * Updates an existing brand configuration.
   * Performs data collisions isolation for unique constraint fields.
   */
  async update(id: string, dto: UpdateBrandDto) {
    // 1. Verify existence
    await this.findOne(id);

    // 2. Conflict Check
    if (dto.name || dto.slug) {
      const conflictingBrand = await this.prisma.brands.findFirst({
        where: {
          OR: [{ name: dto.name }, { slug: dto.slug }],
          NOT: { id },
        },
      });

      if (conflictingBrand) {
        throw new ConflictException("Brand name or slug already in use!");
      }
    }

    // 3. Perform update
    const updatedBrand = await this.prisma.brands.update({
      where: { id },
      data: {
        name: dto.name,
        slug: dto.slug,
        logo_url: dto.logo_url,
        priority: dto.priority,
        status: dto.status,
      },
    });

    // 🚀 FIXED: Add this line!
    await this.invalidateBrandCache();

    return updatedBrand;
  }

  /**
   * Updates display positions sequentially.
   * Used for persisting drag-and-drop UI configurations safely via single transaction.
   */
  async updatePositions(dto: UpdateBrandPositionsDto) {
    await this.prisma.$transaction(
      dto.priorities.map((item) =>
        this.prisma.brands.update({
          where: { id: item.id },
          data: { priority: item.priority },
        }),
      ),
    );

    await this.invalidateBrandCache();
    return { success: true, message: "Brand positions updated successfully!" };
  }

  /**
   * Deletes a specific brand by its identifier.
   */
  async remove(id: string) {
    const brand = await this.findOne(id);

    await this.prisma.brands.delete({
      where: { id },
    });

    await this.invalidateBrandCache();

    return {
      success: true,
      statusCode: 200,
      message: `Brand '${brand.name}' deleted successfully!`,
    };
  }

  /**
   * Mass deletes multiple brand entries simultaneously via array of unique identifiers.
   */
  async bulkDelete(dto: BulkDeleteBrandDto) {
    const deleteResult = await this.prisma.brands.deleteMany({
      where: {
        id: { in: dto.ids },
      },
    });

    await this.invalidateBrandCache();

    return {
      success: true,
      statusCode: 200,
      message: `${deleteResult.count} brands bulk deleted successfully!`,
    };
  }
}
