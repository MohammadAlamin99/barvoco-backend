import {
  IsString,
  IsNumber,
  Min,
  Max,
  IsOptional,
  IsArray,
} from "class-validator";

export class UpdateReviewDto {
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
  createdAt?: string; // 🚀 Added this field
}
