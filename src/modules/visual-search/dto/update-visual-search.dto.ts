import { IsBoolean, IsOptional, IsString, IsNumber } from "class-validator";

export class UpdateVisualSearchDto {
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsNumber()
  searchLimit?: number;
}

export class TestVisualSearchKeyDto {
  @IsString()
  apiKey: string;

  @IsOptional()
  @IsString()
  model?: string;
}
