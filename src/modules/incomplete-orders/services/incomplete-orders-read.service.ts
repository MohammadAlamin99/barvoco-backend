import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(id: unknown): id is string {
  return typeof id === "string" && UUID_REGEX.test(id);
}

interface IncompleteOrdersQuery {
  page?: string | number;
  limit?: string | number;
  startDate?: string;
  endDate?: string;
}

export interface IncompleteCartItem {
  productId?: string | null;
  variantId?: string | null;
  quantity?: number;
  qty?: number;
  unitPrice?: number;
  price?: number;
  productName?: string;
  name?: string;
  image?: string;
  [key: string]: unknown;
}

export interface EnrichedProductSummary {
  name: string;
  images: Prisma.JsonValue;
}

@Injectable()
export class IncompleteOrdersReadService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: IncompleteOrdersQuery) {
    // 0. Sweep any abandoned online orders (> 15 mins, ON_HOLD, UNPAID) into incomplete_orders
    try {
      const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
      const abandoned = await this.prisma.orders.findMany({
        where: {
          payment_method: "SSLCOMMERZ",
          payment_status: "UNPAID",
          status: "ON_HOLD",
          created_at: { lte: fifteenMinutesAgo },
        },
        include: { order_items: true },
        take: 20,
      });

      for (const order of abandoned) {
        await this.prisma.$transaction(async (tx) => {
          const noteTag = `\n[Payment Issue: Payment window expired / Tab closed without completing payment]`;
          const fullAddress = order.customer_address
            ? `${order.customer_address.replace(/\n\[Payment Issue:.*?\]/g, "")}${noteTag}`
            : noteTag.trim();

          const exists = await tx.incompleteOrder.findFirst({
            where: { customer_phone: order.customer_phone },
          });

          if (exists) {
            await tx.incompleteOrder.update({
              where: { id: exists.id },
              data: {
                customer_address: exists.customer_address
                  ? `${exists.customer_address.replace(/\n\[Payment Issue:.*?\]/g, "")}${noteTag}`
                  : noteTag.trim(),
                source: "sslcommerz_abandoned",
                total_amount: order.total_amount_due,
                updated_at: new Date(),
              },
            });
          } else {
            await tx.incompleteOrder.create({
              data: {
                user_id: order.user_id,
                customer_name: order.customer_name,
                customer_phone: order.customer_phone,
                customer_address: fullAddress,
                cart_items: order.order_items.map((i) => ({
                  productId: i.product_id,
                  variantId: i.variant_id,
                  quantity: i.quantity,
                  unitPrice: Number(i.unit_price),
                  productName: i.product_name,
                })),
                total_amount: order.total_amount_due,
                source: "sslcommerz_abandoned",
              },
            });
          }

          // Restore inventory stock
          for (const item of order.order_items) {
            if (item.variant_id) {
              await tx.productVariants.update({
                where: { id: item.variant_id },
                data: { stock: { increment: item.quantity } },
              });
            } else if (item.product_id) {
              await tx.products.update({
                where: { id: item.product_id },
                data: { quantity: { increment: item.quantity } },
              });
            }
          }

          await tx.orders.delete({ where: { id: order.id } });
        });
      }
    } catch {
      // ignore concurrent conflicts
    }

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;

    const where: Prisma.IncompleteOrderWhereInput = {};
    if (query.startDate || query.endDate) {
      const dateCondition: Prisma.DateTimeFilter = {};
      if (query.startDate) {
        dateCondition.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        dateCondition.lte = new Date(query.endDate);
      }
      where.OR = [{ updated_at: dateCondition }, { created_at: dateCondition }];
    }

    const [total, leads] = await this.prisma.$transaction([
      this.prisma.incompleteOrder.count({ where }),
      this.prisma.incompleteOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updated_at: "desc" },
        include: { user: { select: { name: true, phone: true } } },
      }),
    ]);

    const enrichedLeads = await Promise.all(
      leads.map(async (lead) => {
        const rawItems = Array.isArray(lead.cart_items)
          ? (lead.cart_items as unknown as IncompleteCartItem[])
          : [];

        const enrichedItems = await Promise.all(
          rawItems.map(async (item) => {
            let product: EnrichedProductSummary | null = null;
            if (isValidUuid(item.productId)) {
              product = await this.prisma.products.findUnique({
                where: { id: item.productId },
                select: { name: true, images: true },
              });
            }

            return {
              ...item,
              product: product || {
                name: item.name || item.productName || "Product",
                images: typeof item.image === "string" ? [item.image] : [],
              },
            };
          }),
        );

        return {
          ...lead,
          cart_items: enrichedItems,
        };
      }),
    );

    return {
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      data: enrichedLeads,
    };
  }
}
