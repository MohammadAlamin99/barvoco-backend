import {
  IsOptional,
  IsString,
  IsNumber,
  IsUUID,
  IsEnum,
  Min,
} from "class-validator";
import { Type } from "class-transformer";

export enum ProductSort {
  POPULARITY = "popularity",
  NEWEST = "newest",
  TRENDING = "trending",
  PRICE_LOW = "price_low",
  PRICE_HIGH = "price_high",
}

export class SearchProductDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  category_id?: string;

  @IsOptional()
  @IsString()
  category_ids?: string;

  @IsOptional()
  @IsUUID()
  brand_id?: string;

  @IsOptional()
  @IsString()
  tag?: string;

  @IsOptional()
  @IsString()
  tag_id?: string;

  @IsOptional()
  @IsString()
  tag_slug?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  min_price?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  max_price?: number;

  @IsOptional()
  @IsEnum(ProductSort)
  sort?: ProductSort = ProductSort.NEWEST;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 12;
}
