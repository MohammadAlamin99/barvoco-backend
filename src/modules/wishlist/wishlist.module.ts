import { Module } from "@nestjs/common";
import { WishlistController } from "./wishlist.controller";
// import { PrismaService } from 'src/prisma/prisma.service';
import { WishlistService } from "./wishlist.service";

@Module({
  controllers: [WishlistController],
  providers: [WishlistService],
})
export class WishlistModule {}
