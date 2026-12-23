import {
  Injectable,
  ForbiddenException,
  Inject,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateReviewDto } from "../dto/create-review.dto";
import { ReviewStatus, Prisma } from "@prisma/client";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { NotificationService } from "src/modules/notification/notification.service";

@Injectable()
export class ReviewsWriteService {
  constructor(
    private prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private notificationService: NotificationService,
  ) {}

  /**
   * Helper method to clear target reviews cache keys cleanly
   */
  private async clearReviewListCache() {
    try {
      const current =
        (await this.cacheManager.get<number>("reviews:admin:list:version")) ||
        0;
      await this.cacheManager.set("reviews:admin:list:version", current + 1, 0);

      console.log(
        `🚀 Review list cache invalidated (version bumped to ${current + 1}).`,
      );
    } catch (error) {
      console.error("❌ Failed to invalidate review list cache:", error);
    }
  }

  /**
   * Submit a new review
   */
  async createReview(dto: CreateReviewDto, userId?: string) {
    const { productId, rating, comment, images, name, phoneNumber, email } =
      dto;

    let finalName = name;
    let finalPhone = phoneNumber;
    let finalEmail = email;
    let finalUserId: string | null = userId || null;

    // Check product exists
    const product = await this.prisma.products.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException("Product not found");

    // User existence and block check
    if (userId) {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });

      if (!user) {
        throw new NotFoundException("User not found");
      }

      if (user.status === "blocked") {
        throw new ForbiddenException("Your account is blocked.");
      }

      if (user.role === "ADMIN") {
        finalUserId = null;
        finalName = name || user.name;
        finalPhone = phoneNumber || "";
        finalEmail = email;
      } else {
        finalName = name || user.name;
        finalPhone = phoneNumber || user.phone;
        finalEmail = email || user.email;
      }
    }

    // Check if it's a verified purchase
    const hasOrdered = await this.prisma.orderItems.findFirst({
      where: {
        product_id: productId,
        order: {
          OR: [
            { user_id: userId || undefined },
            { customer_phone: finalPhone },
          ],
          status: "DELIVERED",
        },
      },
    });

    // Create the review
    const newReview = await this.prisma.review.create({
      data: {
        product_id: productId,
        user_id: finalUserId,
        name: finalName,
        phone_number: finalPhone,
        email: finalEmail || null,
        rating: rating || 5,
        comment: comment || null,
        images: images || [],
        is_verified: !!hasOrdered,
        status: ReviewStatus.APPROVED,
        created_at:
          dto.createdAt && !isNaN(new Date(dto.createdAt).getTime())
            ? new Date(dto.createdAt)
            : undefined,
      },
    });

    await this.syncProductRating(this.prisma, productId);
    await this.clearReviewListCache();
    // 🚀 TRIGGER NOTIFICATION: Notify Admin of the new review
    // We use a try-catch so review submission doesn't fail if the socket broadcast has an issue
    this.notificationService
      .notifyReviewSubmitted(newReview.name, product.name, newReview.rating)
      .catch((err: unknown) =>
        console.error("🚀 Review Notification Failed:", (err as Error).message),
      );

    return {
      success: true,
      message: "Review submitted successfully",
      data: newReview,
    };
  }

  /** Update review status (APPROVED / REJECTED) */
  async updateStatus(reviewId: string, status: ReviewStatus) {
    const result = await this.prisma.$transaction(async (tx) => {
      const review = await tx.review.update({
        where: { id: reviewId },
        data: { status },
      });

      if (review.product_id) {
        await this.syncProductRating(tx, review.product_id);
      }
      return review;
    });

    await this.clearReviewListCache();
    return result;
  }
  /** Updates images in the database */
  async updateReviewImages(reviewId: string, newImages: string[]) {
    const review = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.review.findUnique({ where: { id: reviewId } });
      if (!existing) throw new BadRequestException("Review not found");

      return await tx.review.update({
        where: { id: reviewId },
        data: { images: newImages },
      });
    });

    await this.clearReviewListCache();
    return review;
  }

  async updateReviewDetails(
    reviewId: string,
    rating: number,
    comment: string,
    images: string[],
    createdAt?: string,
  ) {
    const review = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.review.findUnique({ where: { id: reviewId } });
      if (!existing) throw new NotFoundException("Review not found");

      const imagesToUpdate =
        images && images.length > 0
          ? images
          : (existing?.images as string[]) || [];

      const updated = await tx.review.update({
        where: { id: reviewId },
        data: {
          rating: Number(rating),
          comment,
          images: imagesToUpdate,
          created_at:
            createdAt && !isNaN(new Date(createdAt).getTime())
              ? new Date(createdAt)
              : undefined,
        },
      });

      if (updated.product_id) {
        await this.syncProductRating(tx, updated.product_id);
      }
      return updated;
    });

    await this.clearReviewListCache();
    return review;
  }

  /** Delete a review */
  async deleteReview(reviewId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const review = await tx.review.delete({
        where: { id: reviewId },
      });

      if (review.product_id) {
        await this.syncProductRating(tx, review.product_id);
      }
      return { message: "Review deleted and product stats updated." };
    });

    await this.clearReviewListCache();
    return result;
  }

  /** Internal helper to recalculate product average rating and total count */
  private async syncProductRating(
    tx: Prisma.TransactionClient,
    productId: string,
  ) {
    const stats = await tx.review.aggregate({
      where: {
        product_id: productId,
        status: ReviewStatus.APPROVED,
      },
      _avg: { rating: true },
      _count: { id: true },
    });

    await tx.products.update({
      where: { id: productId },
      data: {
        avg_rating: stats._avg.rating || 0,
        total_reviews: stats._count.id || 0,
      },
    });
  }
}
