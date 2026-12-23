import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEnum,
  IsInt,
  Min,
} from "class-validator";
import { StatusType } from "@prisma/client";

export class CreateBrandDto {
  @IsString()
  @IsNotEmpty({ message: "Brand name is required!" })
  name: string;

  @IsString()
  @IsNotEmpty({ message: "Brand slug is required!" })
  slug: string;

  @IsString()
  @IsOptional()
  logo_url?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  priority?: number = 0;

  @IsEnum(StatusType)
  @IsOptional()
  status?: StatusType;

  @IsString()
  @IsOptional()
  meta_title?: string;

  @IsString()
  @IsOptional()
  meta_tags?: string;

  @IsString()
  @IsOptional()
  meta_description?: string;
}
