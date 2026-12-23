import {
  IsString,
  IsInt,
  IsOptional,
  IsEnum,
  MinLength,
} from "class-validator";
import { StatusType } from "@prisma/client";

export class CreateFaqDto {
  @IsString()
  @MinLength(5)
  question: string;

  @IsString()
  @MinLength(10)
  answer: string;

  @IsOptional()
  @IsInt()
  priority?: number;

  @IsOptional()
  @IsEnum(["active", "draft"])
  status?: StatusType;
}

export class UpdateFaqDto extends CreateFaqDto {}
