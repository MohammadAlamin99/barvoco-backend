import {
  IsString,
  IsNumber,
  Min,
  Max,
  IsOptional,
  IsArray,
  IsUUID,
  IsNotEmpty,
  IsEmail,
} from "class-validator";

export class CreateReviewDto {
  @IsUUID()
  productId: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  phoneNumber?: string;

  @IsEmail()
  @IsOptional()
  email?: string;
  @IsNumber()
  @Min(1)
  @Max(5)
  rating: number;

  @IsString()
  @IsOptional()
  comment?: string;

  @IsArray()
  @IsOptional()
  images?: string[];

  @IsString()
  @IsOptional()
  createdAt?: string;
}
