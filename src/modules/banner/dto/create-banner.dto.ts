import {
  IsOptional,
  IsString,
  IsArray,
  IsNumber,
  IsEnum,
  MaxLength,
} from "class-validator";

export enum BannerStatus {
  ACTIVE = "active",
  DRAFT = "draft",
}

export class CreateBannerDto {
  @IsArray()
  @IsString({ each: true })
  image_url: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  titles?: string[];

  @IsOptional()
  @IsString()
  link_url?: string;

  @IsOptional()
  @IsString()
  meta_title?: string;

  @IsOptional()
  @IsString()
  meta_tags?: string;

  @IsOptional()
  @IsString()
  meta_description?: string;

  @IsOptional()
  @IsNumber()
  position?: number;

  @IsOptional()
  @IsEnum(BannerStatus)
  status?: BannerStatus;
}
