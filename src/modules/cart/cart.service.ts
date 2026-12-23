import { Injectable, BadRequestException } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { AddToCartDto } from "./dto/add-to-cart.dto";
import {
  CampaignsService,
  CampaignDiscount,
} from "../campaigns/campaigns.service";

export type { CampaignDiscount };

@Injectable()
export class CartService {
  constructor(
    private prisma: PrismaService,
    private campaignsService: CampaignsService,
  ) {}

  // marge guest
  async mergeCart(userId: string, guestId: string) {
    const guestCart = await this.prisma.cart.findFirst({
      where: { guest_id: guestId },
      include: { items: true },
    });

    if (!guestCart) return { message: "Guest cart is empty" };

    let userCart = await this.prisma.cart.findUnique({
      where: { user_id: userId },
    });

    if (!userCart) {
      userCart = await this.prisma.cart.create({ data: { user_id: userId } });
    }

    for (const item of guestCart.items) {
      const existingItem = await this.prisma.cartItem.findFirst({
        where: {
          cartId: userCart.id,
          productId: item.productId,
          variantId: item.variantId,
        },
      });

      if (existingItem) {
        await this.prisma.cartItem.update({
          where: { id: existingItem.id },
          data: { quantity: existingItem.quantity + item.quantity },
        });
      } else {
        await this.prisma.cartItem.create({
          data: {
            cartId: userCart.id,
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
          },
        });
      }
    }

    // delete guest data
    await this.prisma.cartItem.deleteMany({ where: { cartId: guestCart.id } });
    await this.prisma.cart.delete({ where: { id: guestCart.id } });

    return { success: true, message: "Cart merged successfully" };
  }

  // ceate cart
  async addToCart(dto: AddToCartDto, userId?: string) {
    const { productId, variantId, quantity, guestId } = dto;
    if (!userId && !guestId)
      throw new BadRequestException("GuestId or Login required");

    let cart = await this.prisma.cart.findFirst({
      where: userId ? { user_id: userId } : { guest_id: guestId },
    });

    if (!cart) {
      cart = await this.prisma.cart.create({
        data: { user_id: userId || null, guest_id: userId ? null : guestId },
      });
    }

    const existingItem = await this.prisma.cartItem.findFirst({
      where: { cartId: cart.id, productId, variantId: variantId || null },
    });

    if (existingItem) {
      return this.prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: existingItem.quantity + quantity },
      });
    }

    return this.prisma.cartItem.create({
      data: {
        cartId: cart.id,
        productId,
        variantId: variantId || null,
        quantity,
      },
    });
  }

  // get cart
  async getCart(userId?: string, guestId?: string) {
    const cart = await this.prisma.cart.findFirst({
      where: userId ? { user_id: userId } : { guest_id: guestId },
      include: {
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
      },
    });

    if (!cart) return { items: [], sub_total: 0 };

    const productIds = cart.items.map((i) => i.productId);
    const discountMap = (await this.campaignsService.getDiscountMapForProducts(
      productIds,
    )) as Map<string, CampaignDiscount>;

    const items = cart.items.map((item) => {
      const product = item.product;
      const variant = item.variant;

      let displayImage: string | null = null;
      if (
        variant?.images &&
        Array.isArray(variant.images) &&
        variant.images.length > 0
      ) {
        displayImage = variant.images[0];
      } else if (
        product.images &&
        Array.isArray(product.images) &&
        (product.images as string[]).length > 0
      ) {
        displayImage = (product.images as string[])[0];
      }

      const sellPrice = variant
        ? Number(variant.price)
        : Number(product.sell_price);

      const campaignDiscount = discountMap.get(product.id);
      const effectivePrice = campaignDiscount
        ? this.campaignsService.calculateFinalPrice(sellPrice, campaignDiscount)
        : sellPrice;

      const quantity = Number(item.quantity);

      return {
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        name: product.name,
        variantInfo: variant?.attributes || null,
        price: effectivePrice,
        sell_price: sellPrice,
        quantity: quantity,
        item_total: effectivePrice * quantity,
        image: displayImage,
        shipping_type: product.shipping_type,
        shipping_config: product.shipping_config,
        campaign_discount: campaignDiscount || null,
        product: {
          id: product.id,
          name: product.name,
          price: effectivePrice,
          sell_price: sellPrice,
          final_price: effectivePrice,
          campaign_discount: campaignDiscount || null,
          featuredImage: displayImage,
          shipping_type: product.shipping_type,
          shipping_config: product.shipping_config,
        },
      };
    });

    const sub_total = items.reduce((acc, i) => acc + i.item_total, 0);

    return {
      cart_id: cart.id,
      items,
      sub_total: sub_total,
    };
  }

  //update cart quantity
  async updateQuantity(itemId: string, quantity: number) {
    return this.prisma.cartItem.update({
      where: { id: itemId },
      data: { quantity },
    });
  }

  // remove item from cart
  async removeItem(itemId: string) {
    return this.prisma.cartItem.delete({ where: { id: itemId } });
  }

  // clear cart
  async clearCart(userId?: string, guestId?: string) {
    const cart = await this.prisma.cart.findFirst({
      where: userId ? { user_id: userId } : { guest_id: guestId },
    });
    if (cart)
      await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    return { success: true };
  }
}
