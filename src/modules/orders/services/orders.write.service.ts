import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import {
  InventoryLogType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  ShippingType,
} from "@prisma/client";
import { randomInt } from "node:crypto";
import { CreateOrderDto } from "../dto/create-order.dto";
import { NotificationService } from "src/modules/notification/notification.service";
import { normalizeBdPhone } from "src/common/utils/phone.util";
import { AuditLoggerService } from "src/modules/audit-logger/audit-logger.service";

interface ShippingConfigItem {
  zone: string;
  charge: number | string;
}

interface CourierConfig {
  [key: string]: number;
}

interface OrderItemData {
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  item_shipping_fee: number;
  campaign_id?: string;
  original_price?: number;
  external_product_id?: string | null;
  external_variant_id?: string | null;
  external_image?: string | null;
  external_attributes?: any;
}

interface CampaignSnapshot {
  id: string;
  discount_value: number | Prisma.Decimal;
  priority: number;
}

interface CreateOrderOptions {
  incompleteOrderId?: string;
  performedBy?: string | null;
}

@Injectable()
export class OrdersWriteService {
  private readonly logger = new Logger(OrdersWriteService.name);

  constructor(
    private prisma: PrismaService,
    private notificationService: NotificationService,
    private readonly auditLogger: AuditLoggerService,
  ) {}

  async createOrder(
    userId: string | null,
    dto: CreateOrderDto,
    options: CreateOrderOptions = {},
  ) {
    // if (!userId) {
    //   throw new UnauthorizedException("Please login to place an order.");
    // }

    const {
      items,
      couponCode,
      paymentMethod,
      shippingArea,
      source,
      courier_city_id,
      courier_zone_id,
      courier_area_id,
      shippingZoneKey,
      advanceAmount,
      status,
      paymentStatus,
      manualDiscount,
      shipping_fee,
      guestId,
      ...customerInfo
    } = dto;

    // Empty order guard
    if (!items || items.length === 0) {
      throw new BadRequestException("Order must contain at least one item.");
    }

    const trimmedName =
      typeof customerInfo.customerName === "string"
        ? customerInfo.customerName.trim()
        : "";
    const trimmedAddress =
      typeof customerInfo.customerAddress === "string"
        ? customerInfo.customerAddress.trim()
        : "";
    const normalizedPhone = normalizeBdPhone(customerInfo.customerPhone);

    if (!trimmedName || trimmedName.length < 2) {
      throw new BadRequestException(
        "Please provide a valid customer name (at least 2 characters).",
      );
    }

    if (!normalizedPhone) {
      throw new BadRequestException(
        "Please provide a valid Bangladeshi phone number (e.g. 01XXXXXXXXX).",
      );
    }

    if (!trimmedAddress || trimmedAddress.length < 5) {
      throw new BadRequestException(
        "Please provide a valid delivery address (at least 5 characters).",
      );
    }

    // Basic quantity sanity check (also enforce with class-validator @Min(1) in DTO)
    for (const item of items) {
      if (
        !item.quantity ||
        item.quantity <= 0 ||
        !Number.isInteger(item.quantity)
      ) {
        throw new BadRequestException("Invalid quantity in order items.");
      }
    }

    if (userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { success_score: true, total_orders: true },
      });

      if (!user) throw new NotFoundException("User not found");

      if (
        user.total_orders > 0 &&
        (Number(user.success_score) || 0) < 70 &&
        paymentMethod === PaymentMethod.COD
      ) {
        throw new BadRequestException(
          `⚠ Cash on Delivery is disabled. Success rate: ${user.success_score}%`,
        );
      }
    }

    // Capture the result of the transaction to use for the notification
    const newOrder = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        // moved inside transaction to avoid race condition on settings change
        const globalSetting = await tx.globalSetting.findFirst();
        const defaultFee = Number(globalSetting?.default_shipping_fee || 0);
        const courierConfig =
          globalSetting?.courier_config as unknown as CourierConfig | null;

        let totalProductCost = 0;
        let totalSellPrice = 0;
        let totalWeight = 0;
        const itemShippingFees: number[] = [];
        const orderItemsData: OrderItemData[] = [];
        const campaignEligibleItems: {
          productId: string;
          quantity: number;
          unitPrice: number;
        }[] = [];

        for (const item of items) {
          // ── EXTERNAL / THIRD-PARTY PRODUCT LOGIC
          if (item.isExternal) {
            // NOTE: externalPrice/externalCost currently come directly from
            // the client (DTO). This is a price-manipulation risk. Ideally,
            // verify/re-fetch these values from an internal source of truth
            // (e.g. a cached external-catalog table) rather than trusting
            // the client. Flagging here since the fix depends on your data model.
            const unitPrice = Number(item.externalPrice) || 0;
            const unitCost = Number(item.externalCost) || 0;

            if (unitPrice <= 0) {
              throw new BadRequestException(
                "Invalid price for external product.",
              );
            }

            const itemShippingFee =
              Number(item.item_shipping_fee) ||
              (courierConfig?.[shippingArea] ?? defaultFee);

            totalSellPrice += unitPrice * item.quantity;
            itemShippingFees.push(itemShippingFee);
            totalProductCost += unitCost * item.quantity;
            totalWeight += Number(item.weight || 0.5) * item.quantity;

            orderItemsData.push({
              product_id: null,
              variant_id: null,
              product_name: item.externalName || "External Product",
              quantity: item.quantity,
              unit_price: unitPrice,
              unit_cost: unitCost,
              item_shipping_fee: itemShippingFee,
              external_product_id: item.externalProductId || null,
              external_variant_id: item.externalVariantId || null,
              external_image: item.externalImage || null,
              external_attributes: item.externalAttributes
                ? JSON.stringify(item.externalAttributes)
                : null,
            });
            continue;
          }

          // ── INTERNAL PRODUCT LOGIC (Main Products)
          if (!item.productId) {
            throw new NotFoundException(
              "productId is required for internal items",
            );
          }

          const product = await tx.products.findUnique({
            where: { id: item.productId },
          });

          if (!product)
            throw new NotFoundException(`Product not found: ${item.productId}`);

          const itemWeight = Number(product["weight"] || 0.5);
          totalWeight += itemWeight * item.quantity;

          let itemShippingFee = 0;

          // Client-supplied item_shipping_fee override removed for internal
          // products — shipping fee is always server-derived to prevent
          // tampering. (Kept for external items above since those typically
          // come from a courier-quote flow.)
          const customConfig =
            product.shipping_config as unknown as ShippingConfigItem[];
          if (product.shipping_type === "FREE") {
            itemShippingFee = 0;
          } else if (
            product.shipping_type === ShippingType.CUSTOM &&
            Array.isArray(customConfig)
          ) {
            if (!shippingArea) {
              throw new BadRequestException("Shipping area is required.");
            }
            const area = shippingArea.toLowerCase();
            const cityConfig = customConfig.find((c) => {
              const z = String(c.zone || "").toLowerCase();
              return (
                z === area ||
                (area === "inside" && z.includes("dhaka")) ||
                (area === "outside" && z.includes("outside")) ||
                (area === "sub_city" &&
                  (z.includes("sub") || z.includes("subcity")))
              );
            });
            itemShippingFee = cityConfig
              ? Number(cityConfig.charge)
              : (courierConfig?.[shippingArea] ?? defaultFee);
          } else {
            itemShippingFee = courierConfig?.[shippingArea] ?? defaultFee;
          }

          itemShippingFees.push(itemShippingFee);

          let unitPrice = Number(product.sell_price);
          let unitCost = Number(product.cost_price);
          let currentStock = product.quantity;
          let variantUpdateId: string | null = null;

          if (item.variantId) {
            const variant = await tx.productVariants.findUnique({
              where: { id: item.variantId },
            });
            if (!variant) throw new NotFoundException(`Variant not found`);
            const variantPrice = Number(variant.price);
            if (variantPrice > 0) {
              unitPrice = variantPrice;
            }
            // use variant-level cost if your schema has it, else fall back
            unitCost = Number(
              (variant as { cost_price?: number }).cost_price ??
                product.cost_price,
            );
            currentStock = variant.stock;
            variantUpdateId = variant.id;
          }

          // Stock validation BEFORE decrementing (prevents overselling)
          if (currentStock < item.quantity) {
            throw new BadRequestException(
              `Insufficient stock for "${product.name}". Available: ${currentStock}, requested: ${item.quantity}`,
            );
          }

          totalProductCost += unitCost * item.quantity;
          totalSellPrice += unitPrice * item.quantity;

          orderItemsData.push({
            product_id: item.productId,
            variant_id: variantUpdateId,
            product_name: product.name,
            quantity: item.quantity,
            unit_price: unitPrice,
            unit_cost: unitCost,
            item_shipping_fee: itemShippingFee,
          });

          campaignEligibleItems.push({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice,
          });

          // Update Inventory (safe now — stock checked above)
          if (variantUpdateId) {
            await tx.productVariants.update({
              where: { id: variantUpdateId },
              data: { stock: { decrement: item.quantity } },
            });
          } else {
            await tx.products.update({
              where: { id: item.productId },
              data: { quantity: { decrement: item.quantity } },
            });
          }

          await tx.inventoryLogs.create({
            data: {
              product_id: item.productId,
              variant_id: variantUpdateId,
              type: InventoryLogType.SALE,
              quantity_change: -item.quantity,
              previous_stock: currentStock,
              current_stock: currentStock - item.quantity,
              note: "Order created",
            },
          });
        }

        // Coupon processing
        let discountAmount = 0;
        let appliedCouponId: string | null = null;
        if (couponCode) {
          const coupon = await tx.coupon.findUnique({
            where: { code: couponCode },
          });
          if (
            coupon &&
            coupon.isActive &&
            new Date(coupon.expiresAt) > new Date()
            // TODO: also check usage_limit / used_count here if your schema
            // tracks coupon usage, and increment it within this transaction.
          ) {
            appliedCouponId = coupon.id;
            discountAmount =
              coupon.discountType === "FIXED"
                ? Number(coupon.discountValue)
                : (totalSellPrice * Number(coupon.discountValue)) / 100;
          }
        }

        // CAMPAIGN AUTO-DISCOUNT
        let campaignDiscountAmount = 0;
        const itemCampaignMap = new Map<string, CampaignSnapshot>();

        if (campaignEligibleItems.length > 0) {
          const now = new Date();
          const productIds = campaignEligibleItems.map((i) => i.productId);

          const campaignLinks = await tx.campaignProducts.findMany({
            where: {
              product_id: { in: productIds },
              campaign: {
                status: "active",
                start_date: { lte: now },
                end_date: { gte: now },
              },
            },
            include: { campaign: true },
          });

          // same product with multiple active campaigns -> take highest priority
          const campaignMap = new Map<
            string,
            (typeof campaignLinks)[0]["campaign"]
          >();
          for (const link of campaignLinks) {
            const existing = campaignMap.get(link.product_id);
            if (!existing || link.campaign.priority > existing.priority) {
              campaignMap.set(link.product_id, link.campaign);
            }
          }

          for (const item of campaignEligibleItems) {
            const campaign = campaignMap.get(item.productId);
            if (campaign) {
              const itemTotal = item.unitPrice * item.quantity;
              const itemDiscount =
                (itemTotal * Number(campaign.discount_value)) / 100;
              campaignDiscountAmount += itemDiscount;
              itemCampaignMap.set(item.productId, campaign);
            }
          }
        }

        discountAmount += campaignDiscountAmount;

        // set campaign snapshot on orderItemsData
        for (const orderItem of orderItemsData) {
          if (!orderItem.product_id) continue; // external item skip
          const campaign = itemCampaignMap.get(orderItem.product_id);
          if (campaign) {
            orderItem.campaign_id = campaign.id;
            orderItem.original_price = orderItem.unit_price;
          }
        }

        const totalShippingFeeResult =
          shipping_fee !== undefined && shipping_fee !== null
            ? Number(shipping_fee)
            : itemShippingFees.length > 0
              ? Math.max(...itemShippingFees)
              : defaultFee;

        const finalDiscount = discountAmount + (manualDiscount || 0);

        // Clamp so total due / profit can't go negative from over-discounting
        const rawTotalDue =
          totalSellPrice +
          totalShippingFeeResult -
          finalDiscount -
          (advanceAmount || 0);
        const totalAmountDue = Math.max(0, rawTotalDue);

        const rawProfit = totalSellPrice - totalProductCost - finalDiscount;

        const timestamp = Date.now();
        const randomSuffix = Math.floor(Math.random() * 1000);
        const orderNumber = await this.generateOrderNumber(tx);
        const invoiceNumber = `INV-${timestamp}-${randomSuffix}`;
        const createdOrder = await tx.orders.create({
          data: {
            user_id: userId,
            order_number: orderNumber,
            invoice_number: invoiceNumber,
            customer_name: trimmedName,
            customer_phone: normalizedPhone,
            customer_address: trimmedAddress,
            customer_note: dto.customerNote ?? dto.customer_note ?? null,
            courier_city_id: courier_city_id || null,
            courier_zone_id: courier_zone_id || null,
            courier_area_id: courier_area_id || null,
            shipping_zone_key: shippingZoneKey || null,
            source: source || "direct",
            total_weight: totalWeight.toString(),
            total_product_cost: totalProductCost.toString(),
            discount_amount: finalDiscount.toString(),
            shipping_fee: totalShippingFeeResult.toString(),
            total_amount_due: totalAmountDue.toString(),
            profit_amount: rawProfit.toString(),
            advance_amount: (advanceAmount || 0).toString(),
            status:
              status ||
              (paymentMethod === PaymentMethod.SSLCOMMERZ ||
              paymentMethod === PaymentMethod.ONLINE
                ? OrderStatus.ON_HOLD
                : OrderStatus.PENDING),
            payment_status: paymentStatus || PaymentStatus.UNPAID,
            payment_method: paymentMethod,
            couponId: appliedCouponId,
            order_items: {
              create: orderItemsData,
            },
          },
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
                  select: { images: true, attributes: true, sku: true },
                },
              },
            },
          },
        });

        const isOnlinePayment =
          paymentMethod === PaymentMethod.SSLCOMMERZ ||
          paymentMethod === PaymentMethod.ONLINE;

        // Automatically delete incomplete order ONLY for COD or confirmed orders.
        // For online payment (SSLCommerz), keep in incomplete orders until payment is completed!
        if (!isOnlinePayment) {
          const cleanupConditions: Prisma.IncompleteOrderWhereInput[] = [];
          if (options.incompleteOrderId) {
            cleanupConditions.push({ id: options.incompleteOrderId });
          }
          if (normalizedPhone) {
            cleanupConditions.push({ customer_phone: normalizedPhone });
          }
          if (
            customerInfo.customerPhone &&
            typeof customerInfo.customerPhone === "string" &&
            customerInfo.customerPhone.trim() &&
            customerInfo.customerPhone.trim() !== normalizedPhone
          ) {
            cleanupConditions.push({
              customer_phone: customerInfo.customerPhone.trim(),
            });
          }
          if (userId) {
            cleanupConditions.push({ user_id: userId });
          }
          if (guestId) {
            cleanupConditions.push({ guest_id: guestId });
          }

          if (cleanupConditions.length > 0) {
            await tx.incompleteOrder.deleteMany({
              where: { OR: cleanupConditions },
            });
          }
        }

        return createdOrder;
      },
    );

    // after create order update audit logger
    await this.auditLogger.log(
      "CREATE",
      "ORDER",
      newOrder.id,
      options.performedBy ?? userId ?? null,
      {
        orderNumber: newOrder.order_number,
        totalAmount: newOrder.total_amount_due,
        customerName: newOrder.customer_name,
        status: newOrder.status,
        paymentStatus: newOrder.payment_status,
      },
    );

    // TRIGGER NOTIFICATION: Notify Admin of the new order.
    // For online payment (SSLCommerz), notification is triggered after payment is confirmed!
    const isOnlinePayment =
      newOrder.payment_method === PaymentMethod.SSLCOMMERZ ||
      newOrder.payment_method === PaymentMethod.ONLINE;

    if (!isOnlinePayment) {
      try {
        await this.notificationService.notifyOrderCreated(
          newOrder.customer_name,
          newOrder.order_number,
          newOrder.total_amount_due.toString(),
        );
      } catch (err: unknown) {
        if (err instanceof Error) {
          console.error("🚀 New Order Notification Failed:", err.message);
        } else {
          console.error("🚀 New Order Notification Failed:", err);
        }
      }
    }

    return newOrder;
  }

  private async generateOrderNumber(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const dateParts = new Intl.DateTimeFormat("en", {
      timeZone: "Asia/Dhaka",
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const datePart = ["year", "month", "day"]
      .map((type) => dateParts.find((part) => part.type === type)?.value)
      .join("");

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const randomPart = randomInt(0, 10_000).toString().padStart(4, "0");
      const orderNumber = `ORD-${datePart}-${randomPart}`;
      const existingOrder = await tx.orders.findUnique({
        where: { order_number: orderNumber },
        select: { id: true },
      });

      if (!existingOrder) return orderNumber;
    }

    throw new Error("Could not generate a unique order number.");
  }
}
