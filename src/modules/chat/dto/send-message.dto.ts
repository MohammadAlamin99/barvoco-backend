import {
  IsUUID,
  IsOptional,
  IsString,
  MaxLength,
  IsArray,
  ValidateNested,
  IsIn,
  IsNumber,
} from "class-validator";
import { Type } from "class-transformer";

export class AttachmentDto {
  @IsString()
  @IsIn(["IMAGE", "VIDEO", "FILE"])
  type: "IMAGE" | "VIDEO" | "FILE";

  @IsString()
  url: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  mimeType?: string;

  @IsNumber()
  @IsOptional()
  size?: number;
}

export class SendMessageDto {
  @IsUUID(4)
  conversationId: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];
}
