import { IsBoolean, IsNumber, IsOptional, IsString } from "class-validator";

export class UpdateCourierSettingsDto {
  // Pathao Courier
  @IsOptional()
  @IsBoolean()
  pathaoEnabled?: boolean;

  @IsOptional()
  @IsString()
  pathaoBaseUrl?: string;

  @IsOptional()
  @IsString()
  pathaoClientId?: string;

  @IsOptional()
  @IsString()
  pathaoClientSecret?: string;

  @IsOptional()
  @IsString()
  pathaoUsername?: string;

  @IsOptional()
  @IsString()
  pathaoPassword?: string;

  @IsOptional()
  @IsNumber()
  pathaoStoreId?: number;

  @IsOptional()
  @IsString()
  pathaoSpecialInstruction?: string;

  // Steadfast Courier
  @IsOptional()
  @IsBoolean()
  steadfastEnabled?: boolean;

  @IsOptional()
  @IsString()
  steadfastBaseUrl?: string;

  @IsOptional()
  @IsString()
  steadfastApiKey?: string;

  @IsOptional()
  @IsString()
  steadfastSecretKey?: string;

  // RedX Courier
  @IsOptional()
  @IsBoolean()
  redxEnabled?: boolean;

  @IsOptional()
  @IsString()
  redxBaseUrl?: string;

  @IsOptional()
  @IsString()
  redxToken?: string;

  @IsOptional()
  @IsString()
  redxStoreId?: string;

  // Paperfly Courier
  @IsOptional()
  @IsBoolean()
  paperflyEnabled?: boolean;

  @IsOptional()
  @IsString()
  paperflyBaseUrl?: string;

  @IsOptional()
  @IsString()
  paperflyUsername?: string;

  @IsOptional()
  @IsString()
  paperflyPassword?: string;
}
