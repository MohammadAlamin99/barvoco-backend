import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  IsEnum,
  Min,
} from "class-validator";
import { StatusType } from "@prisma/client";

export class CreateSupplierDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  slug: string;

  @IsString()
  @IsOptional()
  image_url?: string;

  @IsInt()
  @IsOptional()
  @Min(0)
  priority?: number;

  @IsEnum(StatusType)
  @IsOptional()
  status?: StatusType;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  address?: string;
}
