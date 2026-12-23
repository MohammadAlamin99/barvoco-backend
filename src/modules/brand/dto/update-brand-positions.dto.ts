import { IsArray, IsUUID, IsInt, Min, ValidateNested } from "class-validator";
import { Type } from "class-transformer";

class BrandPriorityItem {
  @IsUUID()
  id: string;

  @IsInt()
  @Min(0)
  priority: number;
}

export class UpdateBrandPositionsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BrandPriorityItem)
  priorities: BrandPriorityItem[];
}
