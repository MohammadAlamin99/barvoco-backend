import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Req,
  Query,
  Param,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { CartService } from "./cart.service";
import { AddToCartDto } from "./dto/add-to-cart.dto";
import { UpdateCartDto } from "./dto/update-cart.dto";
import { OptionalJwtAuthGuard } from "./optional-auth.guard";
import { AuthRequest } from "src/@types/auth-request.interface";

@Controller("cart")
export class CartController {
  constructor(private readonly cartService: CartService) {}

  //create cart or add items to cart
  @Post("add")
  @UseGuards(OptionalJwtAuthGuard)
  async addToCart(@Req() req: AuthRequest, @Body() dto: AddToCartDto) {
    return this.cartService.addToCart(dto, req.user?.id);
  }

  //merge cart data to user cart data
  @Post("merge")
  @UseGuards(AuthGuard("jwt"))
  async mergeCart(@Req() req: AuthRequest, @Body("guestId") guestId: string) {
    return this.cartService.mergeCart(req.user.id, guestId);
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  async getCart(@Req() req: AuthRequest, @Query("guestId") guestId?: string) {
    return this.cartService.getCart(req.user?.id, guestId);
  }

  @Patch("update/:itemId")
  async updateQuantity(
    @Param("itemId") itemId: string,
    @Body() dto: UpdateCartDto,
  ) {
    return this.cartService.updateQuantity(itemId, dto.quantity);
  }

  @Delete("remove/:itemId")
  async removeItem(@Param("itemId") itemId: string) {
    return this.cartService.removeItem(itemId);
  }

  @Delete("clear")
  @UseGuards(OptionalJwtAuthGuard)
  async clearCart(@Req() req: AuthRequest, @Query("guestId") guestId?: string) {
    return this.cartService.clearCart(req.user?.id, guestId);
  }
}
