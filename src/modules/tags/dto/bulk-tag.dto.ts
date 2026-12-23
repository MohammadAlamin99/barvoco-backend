import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsUUID,
  ValidateNested,
  Min,
  ArrayNotEmpty,
  IsOptional,
  IsEnum,
} from "class-validator";
import { Type } from "class-transformer";

// Define which type of order we are updating
export enum OrderUpdateType {
  PRIORITY = "priority",
  DISPLAY_ORDER = "display_order", // For Home Page Sections
}

class PositionItem {
  @IsUUID()
  @IsNotEmpty()
  id: string;

  @IsInt()
  @IsNotEmpty()
  @Min(0)
  position: number; // The new numerical order
}

export class UpdateTagPositionsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => PositionItem)
  positions: PositionItem[];

  @IsOptional()
  @IsEnum(OrderUpdateType)
  type?: OrderUpdateType = OrderUpdateType.PRIORITY;
}

export class BulkDeleteTagDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID("all", { each: true })
  ids: string[];
}

export class TagProductPositionItem {
  @IsUUID()
  @IsNotEmpty()
  product_id: string;

  @IsInt()
  @IsNotEmpty()
  @Min(0)
  position: number;
}

export class UpdateTagProductPositionsDto {
  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => TagProductPositionItem)
  positions?: TagProductPositionItem[];

  @IsArray()
  @IsOptional()
  @IsUUID("all", { each: true })
  product_ids?: string[];
}

export class AddTagProductsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID("all", { each: true })
  product_ids: string[];
}
