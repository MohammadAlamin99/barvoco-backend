import { EmailSettingsService } from "../../email-settings/email-settings.service";
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  Inject,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import {
  OrderStatus,
  OrderItems,
  PaymentStatus,
  Prisma,
  InventoryLogType,
} from "@prisma/client";
import { UpdateOrderDto } from "../dto/update-order.dto";
import { CourierService } from "./courier.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { AuditLoggerService } from "src/modules/audit-logger/audit-logger.service";

// interface OrderItem {
//   product_id: string | null;
//   variant_id: string | null;
//   quantity: number;
// }

@Injectable()
export class OrdersUpdateService {
  private readonly logger = new Logger(OrdersUpdateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly courierService: CourierService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly auditLogger: AuditLoggerService,
    private readonly emailSettingsService: EmailSettingsService,
  ) {}

  /**
   * Main function: Updates the FULL order including items, customer info, and status
   */
  async updateOrderStatus(
    orderId: string,
    dto: UpdateOrderDto,
    adminId?: string,
  ) {
    const {
      status: newStatus,
      items: newItems,
      paymentStatus,
      manualDiscount,
      shipping_fee,
      shippingZoneKey,
      advanceAmount,
      ...otherData
    } = dto;

    // 1. Fetch existing order with current items and coupon
    const order = await this.prisma.orders.findUnique({
      where: { id: orderId },
      include: { order_items: true, coupon: true },
    });

    if (!order) throw new NotFoundException("Order not found");
    const oldStatus = order.status;
    const oldPaymentStatus = order.payment_status;

    // --- SECTION A: COURIER API TRIGGER ---
    let autoTrackingCode = otherData.trackingCode || order.tracking_code;
    let autoCourierStatus = order.courier_status;

    const normalizedInputCourier = otherData.courierName?.trim().toUpperCase();
    const isNewCourier =
      normalizedInputCourier &&
      normalizedInputCourier !== (order.courier_name || "").toUpperCase();

    if (
      newStatus === OrderStatus.SHIFT_TO_COURIER &&
      (oldStatus !== OrderStatus.SHIFT_TO_COURIER ||
        order.courier_status === "BOOKING_FAILED" ||
        isNewCourier)
    ) {
      const courierToUse = normalizedInputCourier || order.courier_name;
      if (!courierToUse) {
        throw new BadRequestException(
          "Please select a courier provider first.",
        );
      }
      try {
        const orderForCourier = {
          ...order,
          ...dto,
          courier_city_id: otherData.courier_city_id ?? order.courier_city_id,
          courier_zone_id: otherData.courier_zone_id ?? order.courier_zone_id,
          courier_area_id: otherData.courier_area_id ?? order.courier_area_id,
        };

        const result = await this.courierService.bookOrder(
          orderForCourier,
          courierToUse,
        );

        if (result) {
          autoTrackingCode = String(result.tracking_code);
          autoCourierStatus = String(result.courier_status);
        }
      } catch (e: unknown) {
        if (e instanceof Error) {
          autoCourierStatus = "BOOKING_FAILED";
          this.logger.error(`Courier API booking failed: ${e.message}`);
        } else {
          autoCourierStatus = "BOOKING_FAILED";
          this.logger.error(`Courier API booking failed: Unknown error`);
        }
      }
    }

    // --- SECTION B: DATABASE TRANSACTION ---
    const updatedResult = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        let finalTotalProductCost = Number(order.total_product_cost);
        let finalTotalSellPrice =
          order.order_items && order.order_items.length > 0
            ? order.order_items.reduce(
                (sum, item) => sum + Number(item.unit_price) * item.quantity,
                0,
              )
            : Number(order.total_amount_due) -
              Number(order.shipping_fee) +
              Number(order.discount_amount);
        let finalTotalWeight = Number(order.total_weight);
        let finalShippingFee = Number(order.shipping_fee);
        if (shipping_fee !== undefined && shipping_fee !== null) {
          finalShippingFee = Number(shipping_fee);
        }

        // 1. If items are modified, handle Inventory Rollback and Re-calculation
        if (newItems && Array.isArray(newItems)) {
          // Rollback Stock for OLD items
          for (const oldItem of order.order_items) {
            if (oldItem.variant_id) {
              await tx.productVariants.update({
                where: { id: oldItem.variant_id },
                data: { stock: { increment: oldItem.quantity } },
              });
            } else if (oldItem.product_id) {
              // ⚡ FIX: Guard against null for TS2322
              await tx.products.update({
                where: { id: oldItem.product_id },
                data: { quantity: { increment: oldItem.quantity } },
              });
            }
          }

          // Delete Old Records
          await tx.orderItems.deleteMany({ where: { order_id: orderId } });

          // Reset counters for new calculation
          finalTotalProductCost = 0;
          finalTotalSellPrice = 0;
          finalTotalWeight = 0;
          const orderItemsData: Prisma.OrderItemsCreateManyInput[] = [];

          for (const item of newItems) {
            const product = await tx.products.findUnique({
              where: { id: item.productId },
            });
            if (!product)
              throw new NotFoundException(
                `Product ${item.productId} not found`,
              );

            let unitPrice = Number(product.sell_price);
            const unitCost = Number(product.cost_price);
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
              variantUpdateId = variant.id;
            }

            finalTotalProductCost += unitCost * item.quantity;
            finalTotalSellPrice += unitPrice * item.quantity;
            finalTotalWeight +=
              Number(product["weight"] || 0.5) * item.quantity;

            orderItemsData.push({
              order_id: orderId,
              product_id: item.productId,
              variant_id: variantUpdateId,
              product_name: product.name,
              quantity: item.quantity,
              unit_price: unitPrice,
              unit_cost: unitCost,
            });

            // Deduct Stock for NEW items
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
          }

          // Save new item set
          await tx.orderItems.createMany({ data: orderItemsData });

          // if (shippingArea) {
          //   finalShippingFee = shippingArea === "inside" ? 60 : 120;
          // }
        } else {
          // If items NOT changed, but status DID change, handle normal inventory groups
          if (newStatus && oldStatus !== newStatus) {
            const stockOutGroup: OrderStatus[] = [
              OrderStatus.PENDING,
              OrderStatus.CONFIRMED,
              OrderStatus.READY_TO_DELIVER,
              OrderStatus.DELIVERED,
              OrderStatus.SHIFT_TO_COURIER,
              OrderStatus.ON_HOLD,
            ];
            const stockInGroup: OrderStatus[] = [
              OrderStatus.CANCELED,
              OrderStatus.RETURNED,
              OrderStatus.PAID_RETURNED,
              OrderStatus.REFUNDED,
              OrderStatus.RETURN_RECEIVED,
            ];

            if (
              stockOutGroup.includes(oldStatus) &&
              stockInGroup.includes(newStatus)
            ) {
              await this.handleInventory(
                tx,
                order.order_items,
                "INCREMENT",
                newStatus,
              );
            } else if (
              stockInGroup.includes(oldStatus) &&
              stockOutGroup.includes(newStatus)
            ) {
              await this.handleInventory(
                tx,
                order.order_items,
                "DECREMENT",
                newStatus,
              );
            }
          }
        }

        // 2. Recalculate Totals
        let discountAmount = 0;
        if (order.coupon) {
          discountAmount =
            order.coupon.discountType === "FIXED"
              ? Number(order.coupon.discountValue)
              : (finalTotalSellPrice * Number(order.coupon.discountValue)) /
                100;
        }

        const finalDiscountAmount =
          manualDiscount !== undefined
            ? discountAmount + (Number(manualDiscount) || 0)
            : Number(order.discount_amount) || 0;

        const finalAdvanceAmount =
          advanceAmount !== undefined
            ? Number(advanceAmount)
            : Number(order.advance_amount) || 0;

        const totalDue =
          finalTotalSellPrice +
          finalShippingFee -
          finalDiscountAmount -
          finalAdvanceAmount;

        const profit =
          finalTotalSellPrice - finalTotalProductCost - finalDiscountAmount;

        // 3. User Success Scoreadvance_amount:
        if (order.user_id && newStatus && oldStatus !== newStatus) {
          await this.calculateUserSuccessScore(
            tx,
            order.user_id,
            oldStatus,
            newStatus,
          );
        }

        // 4. Update Main Order
        const rawPaymentStatus =
          paymentStatus ||
          (dto as any)?.payment_status ||
          (otherData as any)?.payment_status;
        const resolvedPaymentStatus = rawPaymentStatus
          ? (String(rawPaymentStatus).toUpperCase() as PaymentStatus)
          : order.payment_status;

        return await tx.orders.update({
          where: { id: orderId },
          data: {
            status: (newStatus as OrderStatus) || oldStatus,
            payment_status: resolvedPaymentStatus,
            customer_name: otherData.customerName || order.customer_name,
            customer_phone: otherData.customerPhone || order.customer_phone,
            customer_address:
              otherData.customerAddress || order.customer_address,
            customer_note: otherData.customerNote || order.customer_note,
            total_product_cost: finalTotalProductCost,
            total_weight: finalTotalWeight,
            shipping_fee: finalShippingFee,
            discount_amount: finalDiscountAmount,
            advance_amount: finalAdvanceAmount,
            total_amount_due: totalDue,
            profit_amount: profit,
            courier_name: normalizedInputCourier || order.courier_name,
            tracking_code: autoTrackingCode,
            courier_status: autoCourierStatus,
            courier_city_id: otherData.courier_city_id
              ? Number(otherData.courier_city_id)
              : order.courier_city_id,
            courier_zone_id: otherData.courier_zone_id
              ? Number(otherData.courier_zone_id)
              : order.courier_zone_id,
            courier_area_id: otherData.courier_area_id
              ? Number(otherData.courier_area_id)
              : order.courier_area_id,
            shipping_zone_key:
              shippingZoneKey !== undefined
                ? shippingZoneKey
                : order.shipping_zone_key,
            is_on_hold:
              newStatus === OrderStatus.DELIVERED ? false : order.is_on_hold,
          },
        });
      },
    );

    // --- SECTION C: CACHE INVALIDATION (Real-time Fix) ---
    await this.clearOrderCache();

    const rawPaymentStatus =
      paymentStatus ||
      (dto as any)?.payment_status ||
      (otherData as any)?.payment_status;
    const resolvedPaymentStatus = rawPaymentStatus
      ? (String(rawPaymentStatus).toUpperCase() as PaymentStatus)
      : order.payment_status;

    const updatedStatus =
      updatedResult?.status || (newStatus as OrderStatus) || oldStatus;
    const updatedPaymentStatus =
      updatedResult?.payment_status ||
      resolvedPaymentStatus ||
      oldPaymentStatus;

    const isStatusChanged = Boolean(newStatus && updatedStatus !== oldStatus);
    const isPaymentStatusChanged = Boolean(
      rawPaymentStatus && updatedPaymentStatus !== oldPaymentStatus,
    );

    let logAction = "ORDER_UPDATED";
    if (isStatusChanged && isPaymentStatusChanged) {
      logAction = "ORDER_AND_PAYMENT_STATUS_UPDATED";
    } else if (isStatusChanged) {
      logAction = "ORDER_STATUS_UPDATED";
    } else if (isPaymentStatusChanged) {
      logAction = "PAYMENT_STATUS_UPDATED";
    }

    await this.auditLogger.log(
      "UPDATE",
      "ORDER",
      orderId,
      adminId || "SYSTEM",
      {
        action: logAction,
        orderNumber: order.order_number,
        customerName:
          updatedResult?.customer_name ||
          otherData.customerName ||
          order.customer_name,
        customerPhone:
          updatedResult?.customer_phone ||
          otherData.customerPhone ||
          order.customer_phone,
        oldStatus,
        newStatus: updatedStatus,
        oldPaymentStatus,
        newPaymentStatus: updatedPaymentStatus,
        isStatusChanged,
        isPaymentStatusChanged,
        previousData: {
          status: oldStatus,
          payment_status: oldPaymentStatus,
          paymentStatus: oldPaymentStatus,
          customer_name: order.customer_name,
          customer_phone: order.customer_phone,
          customer_address: order.customer_address,
          total_amount_due: order.total_amount_due,
          shipping_fee: order.shipping_fee,
          courier_name: order.courier_name,
        },
        newData: {
          status: updatedStatus,
          payment_status: updatedPaymentStatus,
          paymentStatus: updatedPaymentStatus,
          customer_name:
            updatedResult?.customer_name ||
            otherData.customerName ||
            order.customer_name,
          customer_phone:
            updatedResult?.customer_phone ||
            otherData.customerPhone ||
            order.customer_phone,
          customer_address:
            updatedResult?.customer_address ||
            otherData.customerAddress ||
            order.customer_address,
          total_amount_due: updatedResult?.total_amount_due,
          shipping_fee: updatedResult?.shipping_fee,
          courier_name:
            updatedResult?.courier_name ||
            otherData.courierName ||
            order.courier_name,
        },
        changes: dto,
      },
    );

    // 📧 Automated Transactional Email on Order Status Change (Confirmed / Canceled)
    if (newStatus && newStatus !== oldStatus) {
      if (newStatus === OrderStatus.CONFIRMED) {
        this.emailSettingsService
          .sendOrderTriggerEmail("orderConfirmed", updatedResult)
          .catch((err) =>
            this.logger.error(
              `Error sending orderConfirmed email: ${err?.message || err}`,
            ),
          );
      } else if (newStatus === OrderStatus.CANCELED) {
        this.emailSettingsService
          .sendOrderTriggerEmail("orderCanceled", updatedResult)
          .catch((err) =>
            this.logger.error(
              `Error sending orderCanceled email: ${err?.message || err}`,
            ),
          );
      }
    }

    return updatedResult;
  }

  /**
   * Helper: Adjusts stock
   */
  private async handleInventory(
    tx: Prisma.TransactionClient,
    items: Pick<OrderItems, "product_id" | "variant_id" | "quantity">[],
    action: "INCREMENT" | "DECREMENT",
    status: string,
  ) {
    for (const item of items) {
      let currentStock = 0;
      const changeQty = item.quantity;
      if (item.variant_id) {
        const variant = await tx.productVariants.findUnique({
          where: { id: item.variant_id },
        });
        currentStock = variant?.stock || 0;
        await tx.productVariants.update({
          where: { id: item.variant_id },
          data: {
            stock:
              action === "INCREMENT"
                ? { increment: changeQty }
                : { decrement: changeQty },
          },
        });
      } else if (item.product_id) {
        // ⚡ FIX: null-safe check
        const product = await tx.products.findUnique({
          where: { id: item.product_id },
        });
        currentStock = product?.quantity || 0;
        await tx.products.update({
          where: { id: item.product_id },
          data: {
            quantity:
              action === "INCREMENT"
                ? { increment: changeQty }
                : { decrement: changeQty },
          },
        });
      }

      if (item.product_id) {
        await tx.inventoryLogs.create({
          data: {
            product_id: item.product_id,
            variant_id: item.variant_id,
            type:
              action === "INCREMENT"
                ? InventoryLogType.RETURN
                : InventoryLogType.SALE,
            quantity_change: action === "INCREMENT" ? changeQty : -changeQty,
            previous_stock: currentStock,
            current_stock:
              action === "INCREMENT"
                ? currentStock + changeQty
                : currentStock - changeQty,
            note: `Status rollback: ${status}`,
          },
        });
      }
    }
  }

  /**
   * Helper: User Score Management
   */
  private async calculateUserSuccessScore(
    tx: Prisma.TransactionClient,
    userId: string,
    oldStatus: OrderStatus,
    newStatus: OrderStatus,
  ) {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) return;
    let scoreChange = 0;
    let del = 0,
      ret = 0;
    const penalty: OrderStatus[] = [
      OrderStatus.RETURNED,
      OrderStatus.PAID_RETURNED,
      OrderStatus.RETURN_RECEIVED,
      OrderStatus.REFUNDED,
    ];

    if (newStatus === OrderStatus.DELIVERED) {
      scoreChange += 5;
      del = 1;
    } else if (penalty.includes(newStatus)) {
      scoreChange -= 25;
      ret = 1;
    } else if (newStatus === OrderStatus.CANCELED) {
      scoreChange -= 10;
    }

    if (oldStatus === OrderStatus.DELIVERED) {
      scoreChange -= 5;
      del -= 1;
    } else if (penalty.includes(oldStatus)) {
      scoreChange += 25;
      ret -= 1;
    }

    const finalScore = Math.max(
      0,
      Math.min(100, (Number(user.success_score) || 100) + scoreChange),
    );
    await tx.user.update({
      where: { id: userId },
      data: {
        success_score: finalScore,
        total_delivered: { increment: del },
        total_returned: { increment: ret },
      },
    });
  }

  /**
   * 🚀 Courier Retry Booking
   */
  async retryCourierBooking(
    orderId: string,
    courierName: string,
    adminId: string,
  ) {
    const normalizedCourier = courierName?.trim().toUpperCase();
    if (!normalizedCourier) {
      throw new BadRequestException("Please select a courier provider first.");
    }

    const order = await this.prisma.orders.findUnique({
      where: { id: orderId },
      include: { order_items: true },
    });
    if (!order) throw new NotFoundException("Order not found");

    if (order.tracking_code && order.courier_status !== "BOOKING_FAILED") {
      throw new BadRequestException("Order is already booked with a courier.");
    }

    let result: { tracking_code: string; courier_status: string };
    try {
      result = await this.courierService.bookOrder(order, normalizedCourier);
    } catch (err: any) {
      const data = err?.response?.data;
      let detailedErrors = "";
      if (data?.errors && typeof data.errors === "object") {
        detailedErrors = Object.entries(data.errors)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
          .join(" | ");
      }
      const errorMsg =
        detailedErrors ||
        data?.message ||
        data?.error_description ||
        err?.message ||
        "Failed to book order with courier";
      throw new BadRequestException(
        `Courier booking failed (${normalizedCourier}): ${errorMsg}`,
      );
    }
    const updated = await this.prisma.orders.update({
      where: { id: orderId },
      data: {
        tracking_code: String(result.tracking_code),
        courier_name: normalizedCourier,
        courier_status: result.courier_status,
        status: OrderStatus.SHIFT_TO_COURIER,
      },
    });

    await this.clearOrderCache();

    await this.auditLogger.log(
      "UPDATE",
      "ORDER",
      orderId,
      adminId || "SYSTEM",
      {
        action: "COURIER_BOOKED",
        orderNumber: updated.order_number,
        customerName: updated.customer_name,
        courier: normalizedCourier,
        tracking_code: updated.tracking_code,
        status: updated.status,
      },
    );

    return updated;
  }

  /**
   * Helper: Clears order cache (shared by update + courier booking)
   */
  private async clearOrderCache() {
    try {
      await this.cacheManager.clear();
      this.logger.log("Order cache cleared successfully.");
    } catch (error: unknown) {
      this.logger.error(
        "Failed to clear order cache",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
