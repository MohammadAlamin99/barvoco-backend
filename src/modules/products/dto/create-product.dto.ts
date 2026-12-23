import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsEnum,
  IsArray,
  ValidateNested,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import { ProductStatus, ShippingType } from "@prisma/client";

// ==========================================
// NEW: ATTRIBUTE STRUCTURE DTO
// ==========================================
class AttributeDto {
  @IsString()
  @IsNotEmpty()
  label: string;

  @IsString()
  @IsNotEmpty()
  value: string;

  @IsString()
  @IsOptional()
  type?: string;

  @IsString()
  @IsOptional()
  hex?: string;
}

// ==========================================
// NEW: PRODUCT IMAGE STRUCTURE DTO (SEO)
// Used only for main product images.
// Variant images stay as plain string[] (no SEO needed there).
// ==========================================
class ProductImageDto {
  @IsString({ message: "Image URL must be a string." })
  @IsNotEmpty({ message: "Image URL is required." })
  url: string;

  @IsString({ message: "Image title must be a string." })
  @IsOptional()
  title?: string;

  @IsString({ message: "Alt text must be a string." })
  @IsOptional()
  alt_text?: string;

  @IsString({ message: "Image caption must be a string." })
  @IsOptional()
  caption?: string;
}

// ==========================================
// PRODUCT VARIANT DTO
// ==========================================
class VariantDto {
  @IsArray({ message: "Attributes must be an array of objects." })
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  @IsNotEmpty({ message: "Attributes cannot be empty." })
  attributes: AttributeDto[];

  @IsNumber({}, { message: "Stock must be a number." })
  @Min(0, { message: "Stock must be 0 or greater." })
  stock: number;

  @IsString({ message: "SKU must be a string." })
  @IsNotEmpty({ message: "SKU cannot be empty." })
  sku: string;

  @IsNumber({}, { message: "Price must be a number." })
  @Min(0, { message: "Price cannot be negative." })
  price: number;

  // Variant images: plain URL strings only, no SEO metadata needed here.
  @IsArray({ message: "Variant images must be an array." })
  @IsString({ each: true, message: "Each image URL must be a string." })
  @IsOptional()
  images?: string[];
}
// ==========================================
// MAIN CREATE PRODUCT DTO
// ==========================================
export class CreateProductDto {
  @IsString({ message: "Category ID must be a string." })
  @IsOptional()
  category_id?: string;

  @IsArray({ message: "Category IDs must be an array." })
  @IsString({ each: true, message: "Each category ID must be a string." })
  @IsOptional()
  category_ids?: string[];

  @IsString({ message: "Brand ID must be a string." })
  @IsOptional()
  brand_id?: string;

  @IsString({ message: "Name must be a string." })
  @IsNotEmpty({
    message: "Product name is required.",
  })
  name: string;

  @IsString({ message: "Slug must be a string." })
  @IsNotEmpty({
    message: "Slug is required for URL generation.",
  })
  slug: string;

  @IsString({ message: "Short description must be a string." })
  @IsOptional()
  short_description?: string;

  @IsString({ message: "Description must be a string." })
  @IsNotEmpty({
    message: "Product description is required.",
  })
  description: string;

  @IsNumber({}, { message: "Cost price must be a number." })
  @IsOptional()
  @Min(0, { message: "Cost price must be 0 or greater." })
  cost_price?: number;

  @IsNumber({}, { message: "Regular price must be a number." })
  @IsNotEmpty({
    message: "Regular price is required.",
  })
  @Min(0, { message: "Regular price cannot be negative." })
  regular_price: number;

  @IsNumber({}, { message: "Sell price must be a number." })
  @IsNotEmpty({
    message: "Sell price is required.",
  })
  @Min(0, { message: "Sell price cannot be negative." })
  sell_price: number;

  // SEO Fields
  @IsString({ message: "Meta title must be a string." })
  @IsOptional()
  meta_title?: string;

  @IsString({ message: "Meta tags must be a string." })
  @IsOptional()
  meta_tags?: string;

  @IsString({ message: "Search tags must be a string." })
  @IsOptional()
  search_tags?: string;

  @IsString({ message: "Meta description must be a string." })
  @IsOptional()
  meta_description?: string;

  // Inventory
  @IsNumber({}, { message: "Priority must be a number." })
  @IsOptional()
  priority?: number;

  @IsNumber({}, { message: "Quantity must be a number." })
  @IsOptional()
  @Min(0, { message: "Quantity cannot be negative." })
  quantity?: number;

  @IsString({ message: "unit id must be a string." })
  @IsOptional()
  unit_id?: string;

  @IsString({ message: "Warranty must be a string." })
  @IsOptional()
  warranty?: string;

  @IsString({ message: "SKU must be a string." })
  @IsOptional()
  sku?: string;

  @IsString({ message: "Barcode must be a string." })
  @IsOptional()
  barcode?: string;

  // Arrays
  // Main product images: object array with SEO fields (title, alt_text, caption)
  @IsArray({ message: "Images must be an array." })
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  @IsOptional()
  images?: ProductImageDto[];

  @IsArray({ message: "Real images must be an array." })
  @IsString({ each: true, message: "Each real image URL must be a string." })
  @IsOptional()
  real_images?: string[];

  @IsArray({ message: "Video URLs must be an array." })
  @IsString({ each: true, message: "Each video URL must be a string." })
  @IsOptional()
  video_urls?: string[];

  @IsArray({ message: "Supplier IDs must be an array." })
  @IsString({ each: true, message: "Each supplier ID must be a string." })
  @IsOptional()
  supplier_ids?: string[];

  @IsArray({ message: "Specifications must be an array." })
  @IsOptional()
  specifications?: any[];

  @IsArray({ message: "FAQs must be an array." })
  @IsOptional()
  faqs?: any[];

  @IsEnum(ShippingType, {
    message: "Shipping type must be a valid enum value.",
  })
  @IsOptional()
  shipping_type?: ShippingType;

  @IsArray({ message: "Shipping config must be an array." })
  @IsOptional()
  shipping_config?: any[];

  @IsEnum(ProductStatus, {
    message:
      "Status must be a valid enum (DRAFT, PUBLISHED, OUT_OF_STOCK, INACTIVE).",
  })
  @IsOptional()
  status?: ProductStatus;

  @IsBoolean({ message: "is_variant_mandatory must be a boolean." })
  @IsOptional()
  is_variant_mandatory?: boolean;

  @IsArray({ message: "Tag IDs must be an array." })
  @IsString({ each: true, message: "Each tag ID must be a string." })
  @IsOptional()
  tag_ids?: string[];

  @IsArray({ message: "Variants must be an array." })
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  @IsOptional()
  variants?: VariantDto[];
}
