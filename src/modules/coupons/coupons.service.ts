import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateCouponDto } from "./dto/create-coupon.dto";

@Injectable()
export class CouponsService {
  constructor(private prisma: PrismaService) {}

  // admin logic
  async createCoupon(data: CreateCouponDto) {
    return await this.prisma.coupon.create({
      data: {
        ...data,
        expiresAt: new Date(data.expiresAt),
      },
    });
  }

  // apply cuppon
  async applyCoupon(
    code: string,
    userId: string,
    directOrderData?: {
      productId: string;
      variantId?: string;
      quantity: number;
    },
  ) {
    let orderTotal = 0;

    // direct checkout logic (if data is given, it will be calculated from here)
    if (directOrderData) {
      const product = await this.prisma.products.findUnique({
        where: { id: directOrderData.productId },
        include: { variants: true },
      });

      if (!product) throw new NotFoundException("Product not found");

      const variant = product.variants?.find(
        (v) => v.id === directOrderData.variantId,
      );
      const price = variant
        ? Number(variant.price)
        : Number(product.sell_price);

      orderTotal = price * directOrderData.quantity;
    }
    // 2. cart checkout logic
    else {
      const cart = await this.prisma.cart.findFirst({
        where: { user_id: userId },
        include: {
          items: {
            include: {
              product: true,
              variant: true,
            },
          },
        },
      });

      if (!cart || cart.items.length === 0) {
        throw new BadRequestException("No cart or direct product data found.");
      }

      orderTotal = cart.items.reduce((sum, item) => {
        const price = item.variant
          ? Number(item.variant.price)
          : Number(item.product.sell_price);
        return sum + price * item.quantity;
      }, 0);
    }

    // cupon validation
    const coupon = await this.prisma.coupon.findUnique({ where: { code } });

    if (!coupon || !coupon.isActive)
      throw new NotFoundException("Invalid coupon");
    if (new Date() > coupon.expiresAt)
      throw new BadRequestException("Coupon expired");
    if (coupon.minOrderValue && orderTotal < Number(coupon.minOrderValue))
      throw new BadRequestException(
        `Minimum order value of ${Number(coupon.minOrderValue)} taka is required`,
      );
    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit)
      throw new BadRequestException("Usage limit reached");

    // discount calculation
    let discountAmount = 0;
    if (coupon.discountType === "PERCENTAGE") {
      const calc = (orderTotal * Number(coupon.discountValue)) / 100;
      discountAmount = coupon.maxDiscount
        ? Math.min(calc, Number(coupon.maxDiscount))
        : calc;
    } else {
      discountAmount = Number(coupon.discountValue);
    }
    await this.prisma.coupon.update({
      where: { id: coupon.id },
      data: {
        usedCount: { increment: 1 },
      },
    });
    return {
      couponId: coupon.id,
      code: coupon.code,
      orderTotal: Number(orderTotal.toFixed(2)),
      discountAmount: Number(discountAmount.toFixed(2)),
      finalTotal: Number((orderTotal - discountAmount).toFixed(2)),
    };
  }

  // update coupon
  async updateCoupon(id: string, data: Partial<CreateCouponDto>) {
    const coupon = await this.prisma.coupon.findUnique({ where: { id } });
    if (!coupon) throw new NotFoundException("Coupon not found");

    return await this.prisma.coupon.update({
      where: { id },
      data: {
        ...data,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : coupon.expiresAt,
      },
    });
  }

  // get all coupons
  async getAllCoupons() {
    return await this.prisma.coupon.findMany();
  }

  // delete coupon
  async deleteCoupon(id: string) {
    const coupon = await this.prisma.coupon.findUnique({ where: { id } });

    if (!coupon) throw new NotFoundException("Coupon not found");

    return await this.prisma.coupon.delete({ where: { id } });
  }
}
