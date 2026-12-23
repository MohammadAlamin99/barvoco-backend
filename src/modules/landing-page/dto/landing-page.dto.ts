import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsUUID,
} from "class-validator";

export class CreateLandingPageDto {
  @IsUUID() @IsNotEmpty() productId: string;
  @IsString() @IsNotEmpty() slug: string;

  @IsOptional() @IsString() title?: string;
  @IsString() @IsNotEmpty() headline: string;
  @IsString() @IsNotEmpty() topImage: string;
  @IsOptional() @IsString() subHeadline?: string;

  @IsOptional() @IsArray() offers?: any[];
  @IsOptional() @IsArray() features?: any[];
  @IsOptional() @IsArray() productImages?: string[];
  @IsOptional() @IsArray() reviews?: any[];
  @IsOptional() @IsArray() faqs?: any[];

  @IsOptional() @IsString() videoLink?: string;
  @IsOptional() @IsString() backgroundColor?: string;
  @IsOptional() @IsString() buttonColor?: string;
  @IsOptional() @IsString() textColor?: string;
}
