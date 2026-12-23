import { IsArray, IsUUID, ArrayNotEmpty } from "class-validator";

export class BulkDeleteBrandDto {
  @IsArray()
  @ArrayNotEmpty({ message: "IDs array cannot be empty" })
  @IsUUID("all", { each: true, message: "Each ID must be a valid UUID" })
  ids: string[];
}
