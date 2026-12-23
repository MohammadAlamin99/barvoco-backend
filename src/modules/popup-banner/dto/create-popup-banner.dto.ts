import { IsString, IsOptional, IsBoolean } from "class-validator";

export class CreatePopupBannerDto {
  @IsString()
  image_url: string;

  @IsOptional()
  @IsString()
  link_url?: string;

  @IsOptional()
  @IsBoolean()
  show_once?: boolean;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
