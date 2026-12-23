import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsNotEmpty,
  IsString,
} from "class-validator";

export class BulkDeleteProductsDto {
  @IsArray({ message: "ids must be an array" })
  @ArrayNotEmpty({ message: "Select at least one product" })
  @ArrayMaxSize(100, { message: "You can delete up to 100 products at once" })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  ids: string[];
}
