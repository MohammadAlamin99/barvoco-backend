import { IsBoolean, IsOptional, IsString } from "class-validator";

export class UpdatePaymentSettingsDto {
  @IsOptional()
  @IsBoolean()
  cod_enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  online_payment_enabled?: boolean;

  // SSLCommerz Dynamic Payment Gateway Fields
  @IsOptional()
  @IsBoolean()
  sslcommerz_enabled?: boolean;

  @IsOptional()
  @IsString()
  sslcommerz_store_id?: string;

  @IsOptional()
  @IsString()
  sslcommerz_store_password?: string;

  @IsOptional()
  @IsBoolean()
  sslcommerz_is_live?: boolean;

  @IsOptional()
  @IsString()
  sslcommerz_instructions?: string;

  @IsOptional()
  @IsString()
  sslcommerz_success_url?: string;

  @IsOptional()
  @IsString()
  sslcommerz_fail_url?: string;

  @IsOptional()
  @IsString()
  sslcommerz_cancel_url?: string;

  @IsOptional()
  @IsString()
  sslcommerz_ipn_url?: string;
}
