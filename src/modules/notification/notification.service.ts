import { Injectable, Inject, forwardRef } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { ChatGateway } from "../chat/chat.gateway";

@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => ChatGateway))
    private readonly chatGateway: ChatGateway,
  ) {}

  /**
   * Internal logic to save and broadcast
   */
  private async createNotification(
    title: string,
    message: string,
    type: string,
  ) {
    const notification = await this.prisma.notification.create({
      data: { title, message, type, isRead: false },
    });

    // Broadcast to admins via socket
    if (this.chatGateway?.server) {
      this.chatGateway.server
        .to("admin-global-channel")
        .emit("newNotification", notification);
    }
    return notification;
  }

  async notifyOrderCreated(
    customerName: string,
    orderNumber: string,
    amount: string,
  ) {
    return this.createNotification(
      "🚀 New Order",
      `${customerName} placed order #${orderNumber} (৳${amount})`,
      "ORDER",
    );
  }

  async notifyReviewSubmitted(
    customerName: string,
    productName: string,
    rating: number,
  ) {
    const stars = "⭐".repeat(rating);
    return this.createNotification(
      "✨ New Review",
      `${customerName} rated "${productName}" ${stars}`,
      "REVIEW",
    );
  }

  // --- Methods called by Controller ---

  async getRecent() {
    return this.prisma.notification.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
    });
  }

  async markAsRead(id: string) {
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllAsRead() {
    return this.prisma.notification.updateMany({
      where: { isRead: false },
      data: { isRead: true },
    });
  }
}
