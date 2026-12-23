import { IsString, IsOptional, IsNumber, IsArray } from "class-validator";

export class CaptureIncompleteDto {
  @IsOptional() @IsString() customerName?: string;
  @IsOptional() @IsString() customerPhone?: string;
  @IsOptional() @IsString() customerAddress?: string;
  @IsOptional() @IsArray() items?: any[];
  @IsOptional() @IsNumber() totalAmount?: number;
  @IsOptional() @IsString() source?: string;

  @IsOptional() @IsString() guestId?: string;
}

export class BulkDeleteDto {
  @IsArray() @IsString({ each: true }) ids: string[];
}
