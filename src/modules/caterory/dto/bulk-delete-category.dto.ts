import { IsArray, IsUUID, ArrayNotEmpty } from "class-validator";

export class BulkDeleteCategoryDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID("all", { each: true })
  ids: string[];
}
