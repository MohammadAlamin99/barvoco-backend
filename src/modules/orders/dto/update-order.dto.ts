import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  IsArray,
  ValidateNested,
} from "class-validator";
import { Type, Transform } from "class-transformer";
import { OrderStatus, OrderCommentType, PaymentStatus } from "@prisma/client";

class OrderItemUpdateDto {
  @IsString()
  productId: string;

  @IsString()
  @IsOptional()
  variantId?: string;

  @IsNumber()
  @Min(1)
  quantity: number;
}

export class UpdateOrderDto {
  @IsEnum(OrderStatus)
  @IsOptional()
  status?: OrderStatus;

  @Transform(({ value }) => (typeof value === "string" ? value.toUpperCase() : value))
  @IsEnum(PaymentStatus)
  @IsOptional()
  paymentStatus?: PaymentStatus; // Added to handle financial updates (PAID, PARTIAL, etc.)

  @Transform(({ value }) => (typeof value === "string" ? value.toUpperCase() : value))
  @IsEnum(PaymentStatus)
  @IsOptional()
  payment_status?: PaymentStatus;

  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  @Min(0)
  advanceAmount?: number;

  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  @Min(0)
  manualDiscount?: number;

  @IsString()
  @IsOptional()
  shippingZoneKey?: string;

  @IsString()
  @IsOptional()
  courierName?: string;

  @IsString()
  @IsOptional()
  trackingCode?: string;
  @IsOptional()
  @IsNumber()
  shipping_fee?: number;

  @IsEnum(OrderCommentType)
  @IsOptional()
  comment?: OrderCommentType; // Internal notes or reason for Cancellation/Return

  // Fields for updating Customer Information manually
  @IsString()
  @IsOptional()
  customerName?: string;

  @IsString()
  @IsOptional()
  customerPhone?: string;

  @IsString()
  @IsOptional()
  customerAddress?: string;

  @IsString()
  @IsOptional()
  customerNote?: string;

  // Shipping area specification (e.g., inside/outside)
  @IsString()
  @IsOptional()
  shippingArea?: string;

  // Dynamic order items array for editing products inside the order
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => OrderItemUpdateDto)
  items?: OrderItemUpdateDto[];

  // Courier geography IDs — needed to book with REDX/PATHAO etc.
  @IsNumber()
  @IsOptional()
  courier_city_id?: number;

  @IsNumber()
  @IsOptional()
  courier_zone_id?: number;

  @IsNumber()
  @IsOptional()
  courier_area_id?: number;
}
