import {
  Injectable,
  NotFoundException,
  Inject,
  InternalServerErrorException,
} from "@nestjs/common";
import { Prisma, TestimonialType, PostStatus } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { CreateTestimonialDto } from "./dto/create-testimonial.dto";

interface CacheStore {
  client?: {
    keys(pattern: string): Promise<string[]>;
  };
  getClient?: () => Promise<{
    keys(pattern: string): Promise<string[]>;
  }>;
}

@Injectable()
export class TestimonialsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  /**
   * Safe cache clearing
   */
  private async clearCache() {
    try {
      const store = (this.cacheManager as unknown as { store: CacheStore })
        .store;
      const client = store?.getClient ? await store.getClient() : store?.client;
      if (client && typeof client.keys === "function") {
        const keys = await client.keys("testimonials:*");
        if (keys && keys.length > 0) {
          await Promise.all(keys.map((k: string) => this.cacheManager.del(k)));
          return;
        }
      }
      if (typeof this.cacheManager.clear === "function") {
        await this.cacheManager.clear();
      }
    } catch (error) {
      const err = error as Error;
      console.warn("Cache Invalidation Warning:", err.message);
    }
  }
  /**
   * Create Testimonial
   */
  async create(dto: CreateTestimonialDto) {
    try {
      const testimonial = await this.prisma.testimonial.create({
        data: {
          type: dto.type,
          author_name: dto.author_name,
          author_avatar: dto.author_avatar,
          content: dto.content,
          rating: dto.rating ?? 5,
          video_url: dto.video_url,
          thumbnail: dto.thumbnail,
          status: dto.status ?? PostStatus.DRAFT,
          order: dto.order ?? 0,
        },
      });

      await this.clearCache();
      return testimonial;
    } catch (error) {
      console.error("Prisma Create Error:", error);
      throw new InternalServerErrorException(
        "Failed to create testimonial. Check logs for details.",
      );
    }
  }

  /**
   *  find all testimonial
   */
  async findAll(type?: TestimonialType, isAdmin = false) {
    const cacheKey = `testimonials:list:${type || "all"}:admin:${isAdmin}`;
    const cached = await this.cacheManager.get(cacheKey);
    if (cached) return cached;

    const where: Prisma.TestimonialWhereInput = {};
    if (type) where.type = type;
    if (!isAdmin) where.status = PostStatus.PUBLISHED;

    const data = await this.prisma.testimonial.findMany({
      where,
      orderBy: { order: "asc" },
    });

    await this.cacheManager.set(cacheKey, data, 600000);
    return data;
  }

  /**
   * Update Testimonial
   */
  async update(id: string, dto: Partial<CreateTestimonialDto>) {
    const exists = await this.prisma.testimonial.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException("Testimonial not found");

    const updated = await this.prisma.testimonial.update({
      where: { id },
      data: dto,
    });

    await this.clearCache();
    return updated;
  }

  /**
   * Delete Testimonial
   */
  async remove(id: string) {
    try {
      await this.prisma.testimonial.delete({ where: { id } });
      await this.clearCache();
      return { success: true, message: "Deleted successfully" };
    } catch {
      throw new NotFoundException("Testimonial not found or already deleted");
    }
  }
}
