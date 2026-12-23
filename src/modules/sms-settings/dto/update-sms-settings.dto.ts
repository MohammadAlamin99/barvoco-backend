import {
  IsString,
  IsOptional,
  IsBoolean,
  IsArray,
  ValidateNested,
  IsObject,
} from "class-validator";
import { Type } from "class-transformer";

export class SmsProviderDto {
  @IsString()
  providerId: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  senderId?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  apiSecret?: string;

  @IsBoolean()
  isActive: boolean;

  @IsBoolean()
  isConfigured: boolean;
}

export class SmsTriggersDto {
  @IsOptional()
  @IsBoolean()
  orderPlaced?: boolean;

  @IsOptional()
  @IsBoolean()
  orderConfirmed?: boolean;

  @IsOptional()
  @IsBoolean()
  orderDelivered?: boolean;

  @IsOptional()
  @IsBoolean()
  orderCanceled?: boolean;

  @IsOptional()
  @IsBoolean()
  adminNotification?: boolean;

  @IsOptional()
  @IsBoolean()
  accountRegistered?: boolean;

  @IsOptional()
  @IsBoolean()
  accountLogin?: boolean;
}

export class UpdateSmsSettingsDto {
  @IsOptional()
  @IsString()
  activeProvider?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SmsProviderDto)
  providers?: SmsProviderDto[];

  @IsOptional()
  @IsObject()
  triggers?: SmsTriggersDto;

  @IsOptional()
  @IsString()
  orderMessage?: string;

  @IsOptional()
  @IsString()
  authMessage?: string;

  @IsOptional()
  @IsString()
  adminMessage?: string;
}

export class SaveSmsProviderDto {
  @IsString()
  providerId: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  senderId?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  apiSecret?: string;

  @IsBoolean()
  isActive: boolean;
}

export class SendTestSmsDto {
  @IsString()
  phone: string;

  @IsString()
  message: string;

  @IsOptional()
  @IsString()
  providerId?: string;
}
