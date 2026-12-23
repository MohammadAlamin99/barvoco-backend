import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsArray,
  IsDateString,
  IsEnum,
  Min,
  IsUUID,
} from "class-validator";
import { Type } from "class-transformer";
import { StatusType } from "@prisma/client";

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  slug: string;

  @IsDateString()
  @IsNotEmpty()
  start_date: string;

  @IsDateString()
  @IsNotEmpty()
  end_date: string;

  @IsString()
  @IsOptional()
  banner_url?: string;

  @IsString()
  @IsOptional()
  image?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discount_value: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  min_order_amount: number;

  @IsBoolean()
  @IsOptional()
  is_free_delivery?: boolean;

  @IsEnum(StatusType)
  @IsOptional()
  status?: StatusType;

  @IsOptional()
  @IsArray()
  @IsUUID("4", { each: true })
  product_ids?: string[];
}
