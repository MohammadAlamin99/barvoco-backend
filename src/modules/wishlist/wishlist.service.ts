import {
  Injectable,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";

@Injectable()
export class WishlistService {
  constructor(private prisma: PrismaService) {}

  async addToWishlist(userId: string, productId: string) {
    // 1. Check if product exists
    const product = await this.prisma.products.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException("Product not found");

    // 2. Check if already in wishlist
    const exists = await this.prisma.wishlist.findUnique({
      where: {
        userId_productId: { userId, productId },
      },
    });
    if (exists) throw new ConflictException("Product already in wishlist");

    // 3. Create entry
    return await this.prisma.wishlist.create({
      data: { userId, productId },
    });
  }

  // get wishlist
  async getWishlist(userId: string) {
    return await this.prisma.wishlist.findMany({
      where: { userId },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            images: true,
            sell_price: true,
            regular_price: true,
          },
        },
      },
    });
  }
  async removeFromWishlist(userId: string, productId: string) {
    // Check if it exists before deleting
    const item = await this.prisma.wishlist.findUnique({
      where: {
        userId_productId: { userId, productId },
      },
    });

    if (!item) {
      throw new NotFoundException("This product is not in your wishlist");
    }

    return await this.prisma.wishlist.delete({
      where: {
        userId_productId: { userId, productId },
      },
    });
  }
}
