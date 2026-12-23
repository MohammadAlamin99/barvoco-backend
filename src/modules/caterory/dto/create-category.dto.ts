import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  IsInt,
  IsNumber,
  IsEnum,
  Min,
} from "class-validator";
import { StatusType } from "@prisma/client";

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  slug: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID()
  @IsOptional()
  parent_id?: string;

  @IsString()
  @IsOptional()
  image_url?: string;

  @IsString()
  @IsOptional()
  background_image_url?: string;

  @IsInt()
  @IsOptional()
  @Min(0)
  priority?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  discount?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  merchant_commission?: number;

  @IsString()
  @IsOptional()
  meta_title?: string;

  @IsString()
  @IsOptional()
  meta_tags?: string;

  @IsString()
  @IsOptional()
  meta_description?: string;

  @IsEnum(StatusType)
  @IsOptional()
  status?: StatusType;
}
