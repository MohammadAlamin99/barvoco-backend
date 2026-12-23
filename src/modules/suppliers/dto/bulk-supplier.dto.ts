import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsUUID,
  ValidateNested,
  Min,
  ArrayNotEmpty,
} from "class-validator";
import { Type } from "class-transformer";

class PositionItem {
  @IsUUID()
  @IsNotEmpty()
  id: string;

  @IsInt()
  @IsNotEmpty()
  @Min(0)
  position: number;
}

export class UpdateSupplierPositionsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PositionItem)
  positions: PositionItem[];
}

export class BulkDeleteSupplierDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID("all", { each: true })
  ids: string[];
}
