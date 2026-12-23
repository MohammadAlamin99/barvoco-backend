import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Patch,
  UseGuards,
  Req,
} from "@nestjs/common";
import { CouponsService } from "./coupons.service";
import { AuthGuard } from "@nestjs/passport";
import { UserRole } from "@prisma/client";
import { Roles } from "src/common/decorators/roles.decorator";
import { RolesGuard } from "src/common/guards/roles.guard";
import { CreateCouponDto } from "./dto/create-coupon.dto";
import { ApplyCouponDto } from "./dto/apply-coupon.dto";
import { AuthRequest } from "src/@types/auth-request.interface";

@Controller("coupons")
export class CouponsController {
  constructor(private readonly couponsService: CouponsService) {}

  // Admin create coupon
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @Post()
  async create(@Body() createCouponDto: CreateCouponDto) {
    return await this.couponsService.createCoupon(createCouponDto);
  }

  // Admin get all coupons
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @Get()
  async findAll() {
    return await this.couponsService.getAllCoupons();
  }

  // Admin delete coupon
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @Delete(":id")
  async remove(@Param("id") id: string) {
    return await this.couponsService.deleteCoupon(id);
  }

  // Admin update coupon
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() updateCouponDto: Partial<CreateCouponDto>,
  ) {
    return await this.couponsService.updateCoupon(id, updateCouponDto);
  }

  // Customer apply coupon (Secure way)
  @UseGuards(AuthGuard("jwt"))
  @Post("apply")
  async apply(@Body() dto: ApplyCouponDto, @Req() req: AuthRequest) {
    const userId = req.user.id;
    return await this.couponsService.applyCoupon(
      dto.code,
      userId,
      dto.directOrderData,
    );
  }
}
