import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  UseGuards,
  Req,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Request } from "express";
import { WishlistService } from "./wishlist.service";
import { CreateWishlistDto } from "./dto/wishlist.dto";

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
  };
}

@Controller("wishlist")
@UseGuards(AuthGuard("jwt"))
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  // 🚀 Add product to wishlist
  @Post()
  async add(@Req() req: AuthenticatedRequest, @Body() dto: CreateWishlistDto) {
    const userId = req.user.id;
    return this.wishlistService.addToWishlist(userId, dto.productId);
  }

  // 🚀 Get current user's wishlist
  @Get()
  async get(@Req() req: AuthenticatedRequest) {
    const userId = req.user.id;
    return this.wishlistService.getWishlist(userId);
  }

  // 🚀 Remove product from wishlist
  @Delete(":productId")
  async remove(
    @Req() req: AuthenticatedRequest,
    @Param("productId") productId: string,
  ) {
    const userId = req.user.id;
    return this.wishlistService.removeFromWishlist(userId, productId);
  }
}
