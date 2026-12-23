import { IsBoolean, IsNotEmpty, IsOptional, IsString, IsNumber } from "class-validator";

export class StartSyncDto {
  @IsNotEmpty()
  @IsString()
  siteUrl: string;

  @IsNotEmpty()
  @IsString()
  consumerKey: string;

  @IsNotEmpty()
  @IsString()
  consumerSecret: string;

  @IsOptional()
  @IsBoolean()
  downloadImages?: boolean;

  @IsOptional()
  @IsNumber()
  batchSize?: number;
}
