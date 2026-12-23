import { IsNotEmpty, IsOptional, IsString } from "class-validator";

export class InitSslCommerzPaymentDto {
  @IsNotEmpty()
  @IsString()
  orderId: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerEmail?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  customerAddress?: string;

  @IsOptional()
  @IsString()
  frontendRedirectUrl?: string;
}

export class TestSslCommerzConnectionDto {
  @IsNotEmpty()
  @IsString()
  storeId: string;

  @IsNotEmpty()
  @IsString()
  storePassword: string;

  @IsOptional()
  isLive?: boolean;
}
