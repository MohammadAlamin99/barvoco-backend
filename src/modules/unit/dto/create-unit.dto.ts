import {
  IsString,
  IsNotEmpty,
  IsInt,
  IsOptional,
  IsEnum,
} from "class-validator";
import { StatusType } from "@prisma/client";

export class CreateUnitDto {
  @IsString()
  @IsNotEmpty({ message: "Unit name is required" })
  name: string;

  @IsString()
  @IsNotEmpty({ message: "Unit slug is required" })
  slug: string;

  @IsOptional()
  @IsInt()
  priority?: number;

  @IsOptional()
  @IsEnum(StatusType)
  status?: StatusType;
}
