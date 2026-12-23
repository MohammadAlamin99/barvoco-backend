import { IsOptional, IsString, IsInt, Min, IsEnum } from "class-validator";
import { Type } from "class-transformer";
import { StatusType } from "@prisma/client";

export class BrandQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(StatusType)
  status?: StatusType;
}
