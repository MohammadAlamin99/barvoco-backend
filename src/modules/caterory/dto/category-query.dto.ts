import { IsOptional, IsString, IsEnum } from "class-validator";
import { Transform } from "class-transformer";
import { StatusType } from "@prisma/client";

export class CategoryQueryDto {
  @IsOptional()
  @Transform(({ value }) => Math.max(1, parseInt(value, 10) || 1))
  page?: number = 1;

  @IsOptional()
  @Transform(({ value }) => Math.max(1, parseInt(value, 10) || 10))
  limit?: number = 10;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(StatusType)
  status?: StatusType;
}
