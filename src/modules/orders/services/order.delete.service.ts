import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { OrderStatus, Prisma } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service"; // ⚠️ path adjust koro
import { OrdersCacheService } from "./orders-cache.service";

// Ei status e thakle delete block korbo (courier e pathano hoye geche)
// ⚠️ tomar OrderStatus enum onujayi milao
const NON_DELETABLE_STATUSES: OrderStatus[] = [
  OrderStatus.READY_TO_DELIVER,
  OrderStatus.DELIVERED,
];

@Injectable()
export class OrdersDeleteService {
  private readonly logger = new Logger(OrdersDeleteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersCacheService: OrdersCacheService,
  ) {}

  async deleteOrder(orderId: string, adminId: string) {
    let order: { id: string; user_id: string | null; status: OrderStatus };

    try {
      order = await this.prisma.$transaction(async (tx) => {
        // 1. Order fetch + validate
        const found = await tx.orders.findUnique({
          where: { id: orderId },
        });

        if (!found) {
          throw new NotFoundException("Order not found");
        }

        if (NON_DELETABLE_STATUSES.includes(found.status)) {
          throw new BadRequestException(
            `Order with status ${found.status} cannot be deleted. Cancel it first.`,
          );
        }

        // 2. Child records delete (cascade na thakle)
        await tx.orderItems.deleteMany({ where: { order_id: orderId } });
        // ⚠️ onno relation thakle (payment, statusHistory, courierBooking)
        // egulao ekhane delete koro, jemon:
        // await tx.payments.deleteMany({ where: { order_id: orderId } });

        // 3. Order delete
        await tx.orders.delete({ where: { id: orderId } });

        return { id: found.id, user_id: found.user_id, status: found.status };
      });
    } catch (error) {
      // Onno admin ekoi shathe delete kore felle
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        throw new NotFoundException("Order not found or already deleted");
      }
      throw error;
    }

    // Cache clear fail korle delete response fail korbe na
    try {
      await this.ordersCacheService.clearOrdersCache(
        order.user_id ?? undefined,
      );
      await this.ordersCacheService.clearOrdersCache();
    } catch (cacheError) {
      this.logger.error(
        `Cache clear failed after deleting order ${orderId}`,
        cacheError instanceof Error ? cacheError.stack : String(cacheError),
      );
    }

    this.logger.warn(
      `Order ${orderId} (status: ${order.status}) deleted by admin ${adminId}`,
    );

    return { message: "Order deleted successfully", id: orderId };
  }
}
