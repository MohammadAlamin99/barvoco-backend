// dto/create-testimonial.dto.ts
import {
  IsString,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  IsUrl,
} from "class-validator";
import { TestimonialType, PostStatus } from "@prisma/client";

export class CreateTestimonialDto {
  @IsEnum(TestimonialType)
  type: TestimonialType;

  @IsOptional()
  @IsString()
  author_name?: string;

  @IsOptional()
  @IsString()
  author_avatar?: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsUrl()
  @IsString()
  video_url?: string;

  @IsOptional()
  @IsString()
  thumbnail?: string;

  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @IsOptional()
  @IsInt()
  order?: number;
}
