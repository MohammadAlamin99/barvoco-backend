import { Injectable, NotFoundException, Inject } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { CreateFaqDto, UpdateFaqDto } from "./dto/faq.dto";

@Injectable()
export class FaqsService {
  private readonly CACHE_KEY = "faqs:public";

  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  private async clearCache() {
    await this.cacheManager.del(this.CACHE_KEY);
  }

  // 1. Create FAQ
  async create(dto: CreateFaqDto) {
    const faq = await this.prisma.faqs.create({ data: dto });
    await this.clearCache();
    return faq;
  }

  // 2. Get All Public (Redis Cached)
  async findAllPublic() {
    // Try to get from Redis
    const cachedFaqs = await this.cacheManager.get(this.CACHE_KEY);
    if (cachedFaqs) return cachedFaqs;

    // If not in Redis, get from DB
    const faqs = await this.prisma.faqs.findMany({
      where: { status: "active" },
      orderBy: { priority: "desc" },
    });

    // Save to Redis for 1 hour
    await this.cacheManager.set(this.CACHE_KEY, faqs, 60 * 60 * 1000);
    return faqs;
  }

  // 3. Get All Admin (Not Cached, always fresh)
  async findAllAdmin() {
    return this.prisma.faqs.findMany({
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
    });
  }

  // 4. Find Single
  async findOne(id: string) {
    const faq = await this.prisma.faqs.findUnique({ where: { id } });
    if (!faq) throw new NotFoundException("FAQ not found");
    return faq;
  }

  // 5. Update
  async update(id: string, dto: UpdateFaqDto) {
    await this.findOne(id);
    const updated = await this.prisma.faqs.update({
      where: { id },
      data: dto,
    });
    await this.clearCache();
    return updated;
  }

  // 6. Delete
  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.faqs.delete({ where: { id } });
    await this.clearCache();
    return {
      message: "FAQ deleted successfully",
    };
  }
}
