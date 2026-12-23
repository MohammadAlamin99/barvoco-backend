import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsObject,
  ValidateNested,
  IsInt,
} from "class-validator";
import { Type } from "class-transformer";

class DirectOrderDataDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsOptional()
  @IsString()
  variantId?: string;

  @IsInt()
  @IsNotEmpty()
  quantity: number;
}

export class ApplyCouponDto {
  @IsString()
  @IsNotEmpty()
  code: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DirectOrderDataDto)
  directOrderData?: DirectOrderDataDto;
}
