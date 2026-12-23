import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsObject,
} from "class-validator";

export class EmailTriggersDto {
  @IsOptional()
  @IsBoolean()
  orderConfirmed?: boolean;

  @IsOptional()
  @IsBoolean()
  orderCanceled?: boolean;
}

export class UpdateEmailSettingsDto {
  @IsOptional()
  @IsString()
  smtpHost?: string;

  @IsOptional()
  @IsNumber()
  smtpPort?: number;

  @IsOptional()
  @IsString()
  smtpUser?: string;

  @IsOptional()
  @IsString()
  smtpPass?: string;

  @IsOptional()
  @IsString()
  senderName?: string;

  @IsOptional()
  @IsString()
  encryption?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  logoUrl?: string;

  @IsOptional()
  @IsObject()
  triggers?: EmailTriggersDto;

  @IsOptional()
  @IsString()
  orderConfirmedSubject?: string;

  @IsOptional()
  @IsString()
  orderConfirmedBody?: string;

  @IsOptional()
  @IsString()
  orderCanceledSubject?: string;

  @IsOptional()
  @IsString()
  orderCanceledBody?: string;
}

export class SendTestEmailDto {
  @IsString()
  recipientEmail: string;

  @IsOptional()
  @IsString()
  subject?: string;

  @IsOptional()
  @IsString()
  message?: string;
}
