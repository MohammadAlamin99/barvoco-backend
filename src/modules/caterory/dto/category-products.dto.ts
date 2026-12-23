import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsUUID,
  ValidateNested,
  Min,
  ArrayNotEmpty,
  IsOptional,
} from "class-validator";
import { Type } from "class-transformer";

export class CategoryProductPositionItem {
  @IsUUID()
  @IsNotEmpty()
  product_id: string;

  @IsInt()
  @IsNotEmpty()
  @Min(0)
  position: number;
}

export class UpdateCategoryProductPositionsDto {
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => CategoryProductPositionItem)
  positions?: CategoryProductPositionItem[];

  @IsArray()
  @IsOptional()
  @IsUUID("all", { each: true })
  product_ids?: string[];
}

export class AddCategoryProductsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID("all", { each: true })
  product_ids: string[];
}

