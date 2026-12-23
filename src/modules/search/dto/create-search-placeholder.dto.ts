import {
  IsString,
  IsNotEmpty,
  IsInt,
  IsOptional,
  IsBoolean,
} from "class-validator";

export class CreateSearchPlaceholderDto {
  @IsString()
  @IsNotEmpty()
  text: string;

  @IsInt()
  @IsOptional()
  duration?: number = 3000;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean = true;

  @IsInt()
  @IsOptional()
  order?: number = 0;
}
