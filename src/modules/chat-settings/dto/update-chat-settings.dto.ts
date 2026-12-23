import { IsBoolean, IsOptional, IsString } from "class-validator";

export class UpdateChatSettingsDto {
  @IsOptional()
  @IsBoolean()
  enableLiveChat?: boolean;

  @IsOptional()
  @IsBoolean()
  whatsappFallback?: boolean;

  @IsOptional()
  @IsString()
  welcomeMessage?: string;

  @IsOptional()
  @IsString()
  offlineMessage?: string;

  @IsOptional()
  @IsString()
  supportHourFrom?: string;

  @IsOptional()
  @IsString()
  supportHourTo?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  whatsappUrl?: string;

  @IsOptional()
  @IsString()
  messengerUrl?: string;
}
