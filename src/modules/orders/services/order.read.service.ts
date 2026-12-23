import {
  Injectable,
  NotFoundException,
  Inject,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { Prisma, OrderStatus, PaymentStatus } from "@prisma/client";
import { OrderQuery } from "src/@types/order-query.type";

type OrderItemType = {
  product_id: string | null;
  product_name: string;
  external_variant_id: string | null;
  external_image: string | null;
  external_attributes: Prisma.JsonValue;
};
@Injectable()
export class OrdersReadService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}
  private normalizeOrderItems<T extends { order_items: OrderItemType[] }>(
    order: T,
  ): T {
    const normalizedItems = order.order_items.map((item) => {
      const isExternal = !item.product_id;
      if (!isExternal) return item; // internal item — leave exactly as-is

      return {
        ...item,
        product: {
          name: item.product_name,
          images: item.external_image ? [item.external_image] : [],
        },
        variant: item.external_variant_id
          ? {
              images: item.external_image ? [item.external_image] : [],
              attributes: item.external_attributes ?? [],
            }
          : null,
      };
    });

    return { ...order, order_items: normalizedItems };
  }

  // Get All Orders with Advanced Filtering & Redis Caching
  async findAll(query: OrderQuery) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;

    const search = query.search ?? "";
    const status = query.status ?? "";
    const payment_status = query.payment_status ?? "";
    const source = query.source ?? "";
    const startDate = query.startDate ?? "";
    const endDate = query.endDate ?? "";

    const isRefresh =
      query.refresh === true || query.refresh === "true" || Boolean(query.t);

    // Unique redis cache key for orders
    const cacheKey = `orders:list:page_${page}:limit_${limit}:search_${search}:status_${status}:payment_${payment_status}:source_${source}:range_${startDate}_${endDate}`;

    // Check Redis Cache only if not forced refresh
    if (!isRefresh) {
      const cachedData = await this.cacheManager.get(cacheKey);
      if (cachedData) return cachedData;
    }

    // Dynamic where conditions for Orders
    const where: Prisma.OrdersWhereInput = {};

    // Global Search (Order Number, Name, Phone)
    if (search) {
      where.OR = [
        { order_number: { contains: search, mode: "insensitive" } },
        { customer_name: { contains: search, mode: "insensitive" } },
        { customer_phone: { contains: search, mode: "insensitive" } },
      ];
    }

    // Enum Filters
    if (status) where.status = status as OrderStatus;
    if (payment_status) where.payment_status = payment_status as PaymentStatus;
    if (source) where.source = { contains: source, mode: "insensitive" };

    // Date Range Filtering
    if (startDate || endDate) {
      where.created_at = {};
      if (startDate) where.created_at.gte = new Date(startDate);
      if (endDate) where.created_at.lte = new Date(endDate);
    }

    // Database Transaction for total count and data
    const [total, data] = await this.prisma.$transaction([
      this.prisma.orders.count({ where }),
      this.prisma.orders.findMany({
        where,
        skip,
        take: limit,
        include: {
          order_items: {
            include: {
              product: {
                select: {
                  name: true,
                  images: true,
                  sku: true,
                  real_images: true,
                },
              },
              // NEW: needed so we can build a product/variant fallback
              // for external (Mohasagor) items — same as findOne already had
              variant: {
                select: { images: true, attributes: true, sku: true },
              },
            },
          },
          coupon: true,
        },
        orderBy: { created_at: "desc" }, // Latest orders first
      }),
    ]);

    // NEW: normalize external items in each order
    const normalizedData = data.map((order) => this.normalizeOrderItems(order));

    const result = {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data: normalizedData,
    };

    // Save in Redis for 2 minutes (Keeping it short for Orders)
    await this.cacheManager.set(cacheKey, result, 2 * 60 * 1000);

    return result;
  }

  //  Get Single Order for Invoice or Details
  //  Get Single Order for Invoice or Details
  async findOne(id: string, userId: string | null, isPrivileged = false) {
    const order = await this.prisma.orders.findUnique({
      where: { id },
      include: {
        order_items: {
          include: {
            product: {
              select: {
                name: true,
                images: true,
                sku: true,
                real_images: true,
              },
            },
            variant: {
              select: {
                images: true,
                attributes: true,
                sku: true,
              },
            },
          },
        },
        coupon: true,
      },
    });

    if (!order) {
      throw new NotFoundException(`Order with ID '${id}' not found`);
    }

    // Ownership check — admin/manager (isPrivileged) সব অর্ডার দেখতে পারবে।
    // সাধারণ user শুধু নিজের অর্ডার দেখতে পারবে। guest order (user_id null)
    // এর ক্ষেত্রে orderId জানাই যথেষ্ট (thank-you flow-এর জন্য দরকার)।
    if (!isPrivileged && order.user_id && order.user_id !== userId) {
      throw new ForbiddenException("You don't have access to this order.");
    }

    const normalizedOrder = this.normalizeOrderItems(order);

    const totalAmount =
      Number(order.total_amount_due) +
      Number(order.advance_amount) +
      Number(order.discount_amount);

    return {
      ...normalizedOrder,
      total_bill: totalAmount,
      advanceAmount: order.advance_amount,
      totalDue: order.total_amount_due,
    };
  }

  // get customer orders
  async findCustomerOrders(customerId: string, query: OrderQuery) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;
    const status = query.status ?? "";
    const cacheKey = `orders:customer:${customerId}:page_${page}:limit_${limit}:status_${status}`;
    const cachedData = await this.cacheManager.get(cacheKey);
    if (cachedData) return cachedData;
    const where: Prisma.OrdersWhereInput = {
      user_id: customerId,
    };

    // Filter by status if provided
    if (status) where.status = status as OrderStatus;

    const [total, data] = await this.prisma.$transaction([
      this.prisma.orders.count({ where }),
      this.prisma.orders.findMany({
        where,
        skip,
        take: limit,
        include: {
          order_items: {
            include: {
              product: {
                select: {
                  name: true,
                  images: true,
                  sku: true,
                  real_images: true,
                },
              },
              variant: {
                select: {
                  images: true,
                  attributes: true,
                  sku: true,
                },
              },
            },
          },
        },
        orderBy: { created_at: "desc" },
      }),
    ]);

    // NEW: normalize external items in each order
    const normalizedData = data.map((order) => this.normalizeOrderItems(order));

    const result = {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data: normalizedData,
    };
    await this.cacheManager.set(cacheKey, result, 2 * 60 * 1000);

    return result;
  }
}
