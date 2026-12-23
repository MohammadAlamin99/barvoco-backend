import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

class AttributeDto {
  @IsString()
  label: string;

  @IsString()
  value: string;

  @IsString()
  @IsOptional()
  type?: string;

  @IsString()
  @IsOptional()
  hex?: string;
}

export class UpdateVariantDto {
  @IsNumber({}, { message: "Stock must be a number." })
  @Min(0, { message: "Stock cannot be negative." })
  @IsOptional()
  stock?: number;

  @IsNumber({}, { message: "Price must be a number." })
  @Min(0, { message: "Price cannot be negative." })
  @IsOptional()
  price?: number;

  @IsString({ message: "SKU must be a string." })
  @IsOptional()
  sku?: string;

  @IsArray({ message: "Images must be an array of strings." })
  @IsString({ each: true, message: "Each image URL must be a string." })
  @IsOptional()
  images?: string[];

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  attributes?: AttributeDto[];
}
