import {
  IsString,
  IsInt,
  IsOptional,
  Min,
  IsUUID,
  IsNotEmpty,
} from "class-validator";
import { Type } from "class-transformer";

export class AddToCartDto {
  @IsNotEmpty()
  @IsUUID()
  productId: string;

  @IsOptional()
  @IsUUID()
  variantId?: string;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;

  @IsOptional()
  @IsString()
  guestId?: string;
}
