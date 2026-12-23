import { IsBoolean, IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateMarketingIntegrationsDto {
  @IsOptional()
  @IsBoolean()
  sitemapEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  gtmId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  googleVerificationCode?: string;

  @IsOptional()
  @IsBoolean()
  fbFeedEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fbPixelId?: string;

  // plain token in the request; service encrypts before saving
  @IsOptional()
  @IsString()
  fbPixelAccessToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fbPixelTestEventId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fbDomainVerificationCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  tiktokPixelId?: string;

  @IsOptional()
  @IsString()
  tiktokPixelAccessToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  tiktokTestEventId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  baseScript?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  headerScript?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50000)
  footerScript?: string;

  @IsOptional()
  @IsBoolean()
  ga4Enabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  ga4PropertyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  ga4MeasurementId?: string;

  @IsOptional()
  @IsString()
  ga4CredentialsJson?: string;
}
