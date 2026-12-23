import { IsOptional, IsString, IsNumber } from "class-validator";
import { Type } from "class-transformer";

export class InventoryQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lowStockThreshold?: number = 5; // Default threshold is 5

  @IsOptional()
  @IsString()
  sortBy?: string;
}
