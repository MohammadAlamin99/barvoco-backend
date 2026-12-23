import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { Prisma, ReviewStatus, UserRole } from "@prisma/client";
import { ReviewQuery } from "src/@types/review-query.type";
import { Cache, CACHE_MANAGER } from "@nestjs/cache-manager";

@Injectable()
export class ReviewsReadService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  // 🚀 FIXED: Dynamic metrics accumulator method isolating CUSTOMER logs explicitly
  async getMetricsSummary() {
    const [totalUsers, totalReviews, blockedUsers] = await Promise.all([
      this.prisma.user.count({ where: { role: UserRole.CUSTOMER } }),
      this.prisma.review.count(),
      this.prisma.user.count({
        where: { role: UserRole.CUSTOMER, status: "blocked" },
      }),
    ]);

    return {
      totalUsers,
      totalReviews,
      recurringUsers: 0,
      blockedUsers,
    };
  }

  async getProductReviews(productId: string) {
    const [reviews, ratingStats] = await Promise.all([
      this.prisma.review.findMany({
        where: { product_id: productId, status: ReviewStatus.APPROVED },
        include: { user: { select: { name: true, avatar: true } } },
        orderBy: { created_at: "desc" },
      }),
      this.prisma.review.groupBy({
        by: ["rating"],
        where: { product_id: productId, status: ReviewStatus.APPROVED },
        _count: { rating: true },
      }),
    ]);
    return { reviews, ratingStats };
  }

  // find all review

  async findAllForAdmin(
    query: ReviewQuery & { bypassCache?: string; sortOrder?: string },
  ) {
    // 🚀 Added sortOrder
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;
    const status = query.status ?? "";
    const search = query.search ?? "";

    // 🚀 Logic: Convert 'ASC'/'DESC' from frontend to Prisma-compatible 'asc'/'desc'
    const sort = query.sortOrder?.toLowerCase() === "asc" ? "asc" : "desc";

    const shouldBypass = query.bypassCache === "true";

    // Include sort in cache key so "Newest" and "Oldest" are cached separately
    const version =
      (await this.cacheManager.get<number>("reviews:admin:list:version")) || 0;
    const cacheKey = `reviews:admin:list:v${version}:page_${page}:limit_${limit}:status_${status}:search_${search}:sort_${sort}`;

    if (!shouldBypass) {
      const cachedData = await this.cacheManager.get(cacheKey);
      if (cachedData) return cachedData;
    }
    const where: Prisma.ReviewWhereInput = {};
    if (status) where.status = status as ReviewStatus;

    if (search) {
      where.OR = [
        { comment: { contains: search, mode: "insensitive" } },
        { user: { name: { contains: search, mode: "insensitive" } } },
        { product: { name: { contains: search, mode: "insensitive" } } },
      ];
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.review.count({ where }),
      this.prisma.review.findMany({
        where,
        skip,
        take: limit,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              avatar: true,
              status: true,
            },
          },
          product: {
            select: { id: true, name: true, images: true, slug: true },
          },
        },
        orderBy: { created_at: sort }, // 🚀 Use the dynamic sort variable
      }),
    ]);

    const result = {
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      data,
    };

    if (!shouldBypass) {
      await this.cacheManager.set(cacheKey, result, 5 * 60 * 1000);
    }
    return result;
  }
}
