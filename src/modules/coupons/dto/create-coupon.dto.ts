import {
  IsNotEmpty,
  IsString,
  IsNumber,
  IsEnum,
  IsDateString,
  IsOptional,
  IsBoolean,
} from "class-validator";
import { DiscountType } from "@prisma/client";

export class CreateCouponDto {
  @IsString()
  @IsNotEmpty()
  code: string;

  @IsEnum(DiscountType)
  @IsNotEmpty()
  discountType: DiscountType;

  @IsNumber()
  @IsNotEmpty()
  discountValue: number;

  @IsNumber()
  @IsOptional()
  minOrderValue?: number;

  @IsNumber()
  @IsOptional()
  maxDiscount?: number;

  @IsNumber()
  @IsNotEmpty()
  usageLimit: number;

  @IsDateString()
  @IsNotEmpty()
  expiresAt: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
