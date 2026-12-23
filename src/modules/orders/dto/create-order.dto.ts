import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  ValidateNested,
  IsEnum,
  IsUUID,
  IsNumber,
  IsBoolean,
  Min,
  MinLength,
  Matches,
} from "class-validator";
import { Type, Transform } from "class-transformer";
import { PaymentMethod, OrderStatus, PaymentStatus } from "@prisma/client";
import { sanitizeBdPhone } from "src/common/utils/phone.util";

export class OrderItemDto {
  @IsUUID()
  @IsOptional()
  productId?: string;

  @IsUUID()
  @IsOptional()
  variantId?: string;

  @IsNumber()
  @Min(1)
  quantity: number;
  @IsBoolean()
  @IsOptional()
  isExternal?: boolean;

  @IsString()
  @IsOptional()
  externalName?: string;

  @IsNumber()
  @IsOptional()
  externalPrice?: number;

  @IsNumber()
  @IsOptional()
  externalCost?: number;

  @IsNumber()
  @IsOptional()
  item_shipping_fee?: number;

  @IsNumber()
  @IsOptional()
  weight?: number;

  @IsString()
  @IsOptional()
  externalProductId?: string;

  @IsString()
  @IsOptional()
  externalVariantId?: string;

  @IsString()
  @IsOptional()
  externalImage?: string;

  @IsArray()
  @IsOptional()
  externalAttributes?: Array<{ type: string; label: string; value: string }>;
}

export class CreateOrderDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: "Customer name is required" })
  @MinLength(2, { message: "Customer name must be at least 2 characters" })
  customerName: string;

  /**
   * shippingArea: inside, outside, sub_city
   */
  @IsString()
  @IsNotEmpty()
  shippingArea: "inside" | "outside" | "sub_city";

  @Transform(({ value }) => sanitizeBdPhone(value))
  @IsString()
  @IsNotEmpty({ message: "Customer phone is required" })
  @Matches(/^(?:\+?88)?01[3-9]\d{8}$/, {
    message: "Please provide a valid Bangladeshi phone number (e.g. 01XXXXXXXXX)",
  })
  customerPhone: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: "Customer address is required" })
  @MinLength(5, { message: "Customer address must be at least 5 characters" })
  customerAddress: string;

  @IsString()
  @IsOptional()
  customerNote?: string;

  @IsString()
  @IsOptional()
  customer_note?: string;

  @IsString()
  @IsOptional()
  couponCode?: string;

  @IsEnum(PaymentMethod)
  @IsNotEmpty()
  paymentMethod: PaymentMethod;

  @IsNumber()
  @IsOptional()
  @Min(0)
  advanceAmount?: number;

  @IsOptional()
  @IsNumber()
  shipping_fee?: number;

  @IsString()
  @IsOptional()
  shippingZoneKey?: string;

  @IsEnum(OrderStatus)
  @IsOptional()
  status?: OrderStatus;

  @IsEnum(PaymentStatus)
  @IsOptional()
  paymentStatus?: PaymentStatus;

  @IsNumber()
  @IsOptional()
  @Min(0)
  manualDiscount?: number;

  @IsString()
  @IsOptional()
  source?: string;

  @IsString()
  @IsOptional()
  guestId?: string;

  // ==========================================
  // 🚛 COURIER INTEGRATION FIELDS
  // ==========================================

  @IsNumber()
  @IsOptional()
  courier_city_id?: number;

  @IsNumber()
  @IsOptional()
  courier_zone_id?: number;

  @IsNumber()
  @IsOptional()
  courier_area_id?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}
