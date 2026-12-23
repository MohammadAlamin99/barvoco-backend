import { PaymentMethod } from "@prisma/client";
import {
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";

export class ConfirmIncompleteOrderDto {
  @IsString()
  @IsIn(["inside", "outside", "sub_city"])
  shippingArea: "inside" | "outside" | "sub_city";

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  customerAddress?: string;

  @IsOptional()
  @IsString()
  customerNote?: string;

  @IsOptional()
  @IsString()
  shippingZoneKey?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsNumber()
  @Min(0)
  advanceAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  shipping_fee?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  manualDiscount?: number;

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsOptional()
  @IsNumber()
  courier_city_id?: number;

  @IsOptional()
  @IsNumber()
  courier_zone_id?: number;

  @IsOptional()
  @IsNumber()
  courier_area_id?: number;
}
