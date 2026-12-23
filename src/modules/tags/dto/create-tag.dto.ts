import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  IsEnum,
  Min,
  IsArray,
  IsBoolean,
  IsDateString,
} from "class-validator";
import { StatusType } from "@prisma/client";

export class CreateTagDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  slug: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  image_url?: string;

  @IsString()
  @IsOptional()
  banner_url?: string;

  @IsBoolean()
  @IsOptional()
  show_on_home?: boolean;

  @IsInt()
  @IsOptional()
  @Min(0)
  display_order?: number;

  @IsString()
  @IsOptional()
  display_type?: string;

  @IsInt()
  @IsOptional()
  @Min(1)
  slider_speed?: number;

  @IsInt()
  @IsOptional()
  @Min(1)
  desktop_count?: number;

  @IsInt()
  @IsOptional()
  @Min(1)
  phone_count?: number;

  @IsInt()
  @IsOptional()
  @Min(1)
  desktop_columns?: number;

  @IsInt()
  @IsOptional()
  @Min(1)
  phone_columns?: number;

  @IsInt()
  @IsOptional()
  @Min(0)
  desktop_padding_top?: number;

  @IsInt()
  @IsOptional()
  @Min(0)
  desktop_padding_bottom?: number;

  @IsInt()
  @IsOptional()
  @Min(0)
  phone_padding_top?: number;

  @IsInt()
  @IsOptional()
  @Min(0)
  phone_padding_bottom?: number;

  @IsInt()
  @IsOptional()
  @Min(0)
  priority?: number;

  @IsEnum(StatusType)
  @IsOptional()
  status?: StatusType;

  @IsBoolean()
  @IsOptional()
  is_flash_sale?: boolean;

  @IsDateString()
  @IsOptional()
  start_date?: string;

  @IsDateString()
  @IsOptional()
  end_date?: string;

  @IsString()
  @IsOptional()
  meta_title?: string;

  @IsString()
  @IsOptional()
  meta_tags?: string;

  @IsString()
  @IsOptional()
  meta_description?: string;

  // --- Relations ---
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  product_ids?: string[];
}
