import { Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { OrderStatus, Prisma } from "@prisma/client";
import dayjs from "dayjs";
import { OrderStat } from "src/@types/order.stat.type";

@Injectable()
export class BusinessReportService {
  constructor(private prisma: PrismaService) {}

  async getSummary(filter?: string) {
    const startDate = this.getStartDate(filter);
    const dateFilter = { created_at: { gte: startDate } };

    return await this.prisma.$transaction(
      async (tx) => {
        // 1. Lifecycle Stats: Count and Total Amount grouped by Status
        const orderGroups = await tx.orders.groupBy({
          by: ["status"],
          where: dateFilter,
          _sum: { total_amount_due: true, profit_amount: true },
          _count: { id: true },
        });

        // FIX: Define stats as a Partial Record to handle missing statuses safely
        const stats: Partial<Record<OrderStatus, OrderStat>> = {};

        orderGroups.forEach((g) => {
          stats[g.status] = {
            amount: Number(g._sum.total_amount_due || 0),
            count: g._count.id,
            profit: Number(g._sum.profit_amount || 0),
          };
        });

        // 2. Profit On Hold: Potential profit from orders currently in transit
        const profitOnHold = await tx.orders.aggregate({
          where: {
            ...dateFilter,
            status: {
              in: [
                OrderStatus.PENDING,
                OrderStatus.CONFIRMED,
                OrderStatus.READY_TO_DELIVER,
              ],
            },
          },
          _sum: { profit_amount: true },
        });

        // 3. Stock Statistics: Real-time inventory valuation
        const products = await tx.products.findMany({
          select: { quantity: true, cost_price: true },
        });

        const variants = await tx.productVariants.findMany({
          select: { stock: true, product: { select: { cost_price: true } } },
        });

        // Stock Calculations
        const stockQuantity =
          products.reduce((sum, p) => sum + p.quantity, 0) +
          variants.reduce((sum, v) => sum + v.stock, 0);

        const stockAmount =
          products.reduce(
            (sum, p) => sum + p.quantity * Number(p.cost_price),
            0,
          ) +
          variants.reduce(
            (sum, v) => sum + v.stock * Number(v.product.cost_price || 0),
            0,
          );

        const defaultStat = { amount: 0, count: 0, profit: 0 };

        return {
          salesAndProfit: {
            newOrder: stats[OrderStatus.PENDING] || defaultStat,
            shippedOrder: stats[OrderStatus.READY_TO_DELIVER] || defaultStat,
            deliveredOrder: stats[OrderStatus.DELIVERED] || defaultStat,
            returnedOrder: stats[OrderStatus.RETURNED] || defaultStat,
            salesProfit: stats[OrderStatus.DELIVERED]?.profit || 0,
            deliveryProfit: 0,
          },
          stockStatistics: {
            stockAmount: parseFloat(stockAmount.toFixed(2)),
            stockQuantity: stockQuantity,
            profitOnHold: Number(profitOnHold._sum.profit_amount || 0),
          },
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  private getStartDate(filter?: string): Date {
    const now = dayjs();
    if (filter === "day") return now.startOf("day").toDate();
    if (filter === "month") return now.startOf("month").toDate();
    if (filter === "year") return now.startOf("year").toDate();
    return new Date(0); // All time
  }
}
