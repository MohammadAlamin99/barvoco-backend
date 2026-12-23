import { IsOptional, IsString } from "class-validator";

export class SslCommerzCallbackDto {
  @IsOptional()
  @IsString()
  tran_id?: string;

  @IsOptional()
  @IsString()
  val_id?: string;

  @IsOptional()
  @IsString()
  amount?: string;

  @IsOptional()
  @IsString()
  card_type?: string;

  @IsOptional()
  @IsString()
  store_amount?: string;

  @IsOptional()
  @IsString()
  bank_tran_id?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  tran_date?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  card_issuer?: string;

  @IsOptional()
  @IsString()
  card_brand?: string;

  @IsOptional()
  @IsString()
  card_sub_brand?: string;

  @IsOptional()
  @IsString()
  card_issuer_country?: string;

  @IsOptional()
  @IsString()
  card_issuer_country_code?: string;

  @IsOptional()
  @IsString()
  store_id?: string;

  @IsOptional()
  @IsString()
  verify_sign?: string;

  @IsOptional()
  @IsString()
  verify_key?: string;

  @IsOptional()
  @IsString()
  risk_level?: string;

  @IsOptional()
  @IsString()
  risk_title?: string;

  @IsOptional()
  @IsString()
  value_a?: string; // Order ID

  @IsOptional()
  @IsString()
  value_b?: string; // Optional frontend redirect URL

  @IsOptional()
  @IsString()
  value_c?: string;

  @IsOptional()
  @IsString()
  value_d?: string;

  @IsOptional()
  @IsString()
  error?: string;
}
