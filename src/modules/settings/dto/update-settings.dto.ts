import {
  IsOptional,
  IsString,
  IsObject,
  IsNumber,
  IsArray,
  IsEmail,
} from "class-validator";

export class UpdateSettingsDto {
  @IsOptional() @IsString() primary_logo?: string;
  @IsOptional() @IsString() header_logo?: string;
  @IsOptional() @IsString() footer_logo?: string;
  @IsOptional() @IsString() favicon?: string;
  @IsOptional() @IsString() invoice_logo?: string;
  @IsOptional() @IsString() announcement?: string;
  @IsOptional() @IsEmail() contact_email?: string;
  @IsOptional() @IsString() branding_text?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() about_content?: string;
  @IsOptional() @IsString() privacy_content?: string;
  @IsOptional() @IsString() terms_content?: string;
  @IsOptional() @IsString() return_content?: string;
  @IsOptional() @IsArray() social_links?: any[];
  @IsOptional() @IsArray() offers?: any[];
  @IsOptional() @IsObject() chat_support?: any;
  @IsOptional() @IsObject() site_toggles?: any;
  @IsOptional() @IsObject() theme_colors?: any;
  @IsOptional() @IsNumber() low_stock_threshold?: number;
  @IsOptional() @IsString() shop_country?: string;
  @IsOptional() @IsString() shop_currency?: string;
  @IsOptional() @IsObject() seo_config?: any;
  @IsOptional() @IsObject() social_login?: any;
}
