import { Type } from "class-transformer";
import { IsOptional, IsNumber, IsObject } from "class-validator";

export class UpdateShippingSettingDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  default_shipping_fee?: number;

  @IsOptional()
  @IsObject()
  courier_config?: Record<string, any>;
}
