import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsUUID,
  ValidateNested,
  Min,
} from "class-validator";
import { Type } from "class-transformer";

class PriorityItem {
  @IsUUID()
  @IsNotEmpty()
  id: string;

  @IsInt()
  @IsNotEmpty()
  @Min(0)
  priority: number;
}

export class UpdateCategoryPositionsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PriorityItem)
  priority: PriorityItem[];
}
