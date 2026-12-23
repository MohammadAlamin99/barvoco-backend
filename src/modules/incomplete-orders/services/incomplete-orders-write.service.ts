import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PaymentMethod } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { CaptureIncompleteDto } from "../dto/capture-incomplete.dto";
import { ConfirmIncompleteOrderDto } from "../dto/confirm-incomplete.dto";
import { CreateOrderDto } from "src/modules/orders/dto/create-order.dto";
import { OrdersWriteService } from "src/modules/orders/services/orders.write.service";
import { normalizeBdPhone } from "src/common/utils/phone.util";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(id: unknown): id is string {
  return typeof id === "string" && UUID_REGEX.test(id);
}

interface CartItem {
  productId?: string;
  variantId?: string | null;
  qty?: number | string;
  price?: number | string;
  name?: string;
  image?: string;
}

@Injectable()
export class IncompleteOrdersWriteService {
  constructor(
    private prisma: PrismaService,
    private readonly ordersWriteService: OrdersWriteService,
  ) {}

  async trackIncomplete(userId: string | null, dto: CaptureIncompleteDto) {
    const items = (dto.items as unknown as CartItem[]) || [];
    const { customerPhone, customerName, customerAddress, source, guestId } =
      dto;

    try {
      // 0. CHECK IF RECENT ORDER EXISTS
      // If customer already successfully placed an order in the last 15 minutes,
      // skip tracking to prevent race conditions or unload beacons from recreating leads.
      const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
      const recentOrderConditions: any[] = [];
      const validUserId = isValidUuid(userId) ? userId : null;
      if (validUserId) {
        recentOrderConditions.push({ user_id: validUserId });
      }
      if (
        customerPhone &&
        typeof customerPhone === "string" &&
        customerPhone.trim().length > 0
      ) {
        recentOrderConditions.push({ customer_phone: customerPhone.trim() });
        const normPhone = normalizeBdPhone(customerPhone.trim());
        if (normPhone && normPhone !== customerPhone.trim()) {
          recentOrderConditions.push({ customer_phone: normPhone });
        }
      }

      if (recentOrderConditions.length > 0) {
        const recentOrder = await this.prisma.orders.findFirst({
          where: {
            OR: recentOrderConditions,
            created_at: { gte: fifteenMinutesAgo },
          },
          select: { id: true },
        });
        if (recentOrder) {
          return { success: true, message: "Order already completed recently" };
        }
      }
      // 1. Calculate totals
      let calculatedTotal = 0;
      const itemsWithVerifiedPrices: any[] = [];

      for (const item of items) {
        let unitPrice = 0;
        const rawVariantId = item.variantId;
        const validVariantId = isValidUuid(rawVariantId) ? rawVariantId : null;
        const rawProductId = item.productId;
        const validProductId = isValidUuid(rawProductId) ? rawProductId : null;

        if (validVariantId) {
          const variant = await this.prisma.productVariants.findUnique({
            where: { id: validVariantId },
            select: { price: true },
          });
          unitPrice = variant ? Number(variant.price) : 0;
        } else if (validProductId) {
          const product = await this.prisma.products.findUnique({
            where: { id: validProductId },
            select: { sell_price: true },
          });
          unitPrice = product ? Number(product.sell_price) : 0;
        }

        // Fallback to item.price if unitPrice was not found in DB
        if (unitPrice === 0 && item.price) {
          unitPrice = Number(item.price) || 0;
        }

        const quantity = Number(item.qty) || 1;
        const subTotal = unitPrice * quantity;
        calculatedTotal += subTotal;

        itemsWithVerifiedPrices.push({
          productId: item.productId || validProductId || "",
          variantId: validVariantId,
          qty: quantity,
          price: unitPrice,
          subTotal: subTotal,
          name: item.name || undefined,
          image: item.image || undefined,
        });
      }

      // 2. IDENTIFICATION LOGIC
      const orConditions: any[] = [];
      if (validUserId) orConditions.push({ user_id: validUserId });
      if (
        customerPhone &&
        typeof customerPhone === "string" &&
        customerPhone.trim().length > 0
      ) {
        orConditions.push({ customer_phone: customerPhone.trim() });
      }
      if (
        guestId &&
        typeof guestId === "string" &&
        guestId.trim().length > 0
      ) {
        orConditions.push({ guest_id: guestId.trim() });
      }

      let existing: any = null;
      if (orConditions.length > 0) {
        // Only reuse an existing lead if it was active within the last 24 hours
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        existing = await this.prisma.incompleteOrder.findFirst({
          where: {
            OR: orConditions,
            updated_at: { gte: twentyFourHoursAgo },
          },
          orderBy: { updated_at: "desc" },
        });
      }

      const leadData = {
        customer_name:
          (customerName && customerName.trim()) ||
          existing?.customer_name ||
          "Anonymous Guest",
        customer_phone:
          (customerPhone && customerPhone.trim()) ||
          existing?.customer_phone ||
          null,
        customer_address:
          (customerAddress && customerAddress.trim()) ||
          existing?.customer_address ||
          null,
        guest_id: guestId || existing?.guest_id || null,
        source: source || existing?.source || "direct",
        cart_items:
          itemsWithVerifiedPrices.length > 0
            ? itemsWithVerifiedPrices
            : existing?.cart_items || [],
        total_amount:
          calculatedTotal > 0
            ? calculatedTotal
            : (dto.totalAmount ?? existing?.total_amount ?? 0),
        user_id: validUserId || existing?.user_id || null,
      };

      // 3. Save or Update
      const savedLead =
        existing && existing.id
          ? await this.prisma.incompleteOrder.update({
              where: { id: existing.id },
              data: leadData,
            })
          : await this.prisma.incompleteOrder.create({
              data: leadData,
            });

      return savedLead;
    } catch (error: any) {
      console.error("Tracking Error:", error.message);
      return { success: false, message: error.message };
    }
  }

  async deleteIncomplete(id: string) {
    try {
      return await this.prisma.incompleteOrder.delete({ where: { id } });
    } catch {
      throw new NotFoundException("Incomplete order not found");
    }
  }

  async confirmIncomplete(
    id: string,
    dto: ConfirmIncompleteOrderDto,
    confirmedBy: string,
  ) {
    const lead = await this.prisma.incompleteOrder.findUnique({
      where: { id },
    });

    if (!lead) {
      throw new NotFoundException("Incomplete order not found");
    }

    if (!Array.isArray(lead.cart_items) || lead.cart_items.length === 0) {
      throw new BadRequestException(
        "Cannot confirm an incomplete order without cart items.",
      );
    }

    const items = lead.cart_items.map((cartItem) => {
      if (
        typeof cartItem !== "object" ||
        cartItem === null ||
        Array.isArray(cartItem)
      ) {
        throw new BadRequestException(
          "Incomplete order contains invalid items.",
        );
      }

      const productId = cartItem.productId;
      const variantId = cartItem.variantId;
      const rawQuantity = cartItem.qty;
      const quantity =
        typeof rawQuantity === "number"
          ? rawQuantity
          : typeof rawQuantity === "string"
            ? Number(rawQuantity)
            : Number.NaN;

      if (
        typeof productId !== "string" ||
        !Number.isInteger(quantity) ||
        quantity < 1
      ) {
        throw new BadRequestException(
          "Incomplete order contains invalid items.",
        );
      }

      return {
        productId,
        ...(isValidUuid(variantId) ? { variantId } : {}),
        quantity,
      };
    });

    const customerName = dto.customerName ?? lead.customer_name;
    const customerPhone = dto.customerPhone ?? lead.customer_phone;
    const customerAddress = dto.customerAddress ?? lead.customer_address;

    if (!customerName || !customerPhone || !customerAddress) {
      throw new BadRequestException(
        "Customer name, phone and address are required to confirm the order.",
      );
    }

    const orderDto: CreateOrderDto = {
      customerName,
      customerPhone,
      customerAddress,
      shippingArea: dto.shippingArea,
      shippingZoneKey: dto.shippingZoneKey,
      paymentMethod: dto.paymentMethod ?? PaymentMethod.COD,
      items,
      source: lead.source,
      customerNote: dto.customerNote,
      couponCode: dto.couponCode,
      advanceAmount: dto.advanceAmount,
      shipping_fee: dto.shipping_fee,
      manualDiscount: dto.manualDiscount,
      courier_city_id: dto.courier_city_id,
      courier_zone_id: dto.courier_zone_id,
      courier_area_id: dto.courier_area_id,
    };

    return this.ordersWriteService.createOrder(lead.user_id, orderDto, {
      incompleteOrderId: lead.id,
      performedBy: confirmedBy,
    });
  }

  async bulkDeleteIncomplete(ids: string[]) {
    return await this.prisma.incompleteOrder.deleteMany({
      where: { id: { in: ids } },
    });
  }

  async removeAfterSuccess(userId: string | null, phone: string) {
    const orConditions: any[] = [];
    if (isValidUuid(userId)) orConditions.push({ user_id: userId });
    if (phone && phone.trim()) orConditions.push({ customer_phone: phone.trim() });

    if (orConditions.length > 0) {
      await this.prisma.incompleteOrder.deleteMany({
        where: { OR: orConditions },
      });
    }
  }
}
