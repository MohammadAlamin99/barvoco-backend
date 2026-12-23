// dto/create-blog.dto.ts
import {
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  IsUrl,
  IsNumber,
} from "class-validator";
import { PostStatus } from "@prisma/client";

export class CreateBlogDto {
  @IsString()
  title: string;

  @IsString()
  slug: string;

  @IsString()
  content: string;

  @IsOptional()
  @IsString()
  featured_image?: string;

  @IsOptional()
  @IsString()
  @IsUrl()
  youtube_link?: string;

  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @IsOptional()
  @IsNumber()
  order?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  product_ids?: string[];

  @IsOptional()
  @IsString()
  meta_title?: string;

  @IsOptional()
  @IsString()
  meta_tag?: string;

  @IsOptional()
  @IsString()
  meta_description?: string;
}
