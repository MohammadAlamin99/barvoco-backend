import { IsNotEmpty, IsOptional, IsString } from "class-validator";

export class CreateProductRequestDto {
  @IsNotEmpty({ message: "Product name is required" })
  @IsString()
  product_name: string;

  @IsNotEmpty({ message: "Description is required" })
  @IsString()
  description: string;

  @IsNotEmpty({ message: "Mobile number is required" })
  @IsString()
  phone: string;

  @IsOptional()
  @IsString()
  image?: string;
}
