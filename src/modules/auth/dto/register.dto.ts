import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from "class-validator";

export class RegisterDto {
  @IsString()
  @IsNotEmpty({ message: "Full name is required" })
  name: string;

  @IsString()
  @IsNotEmpty({ message: "Phone number is required" })
  @Matches(/^(\+88)?01[3-9]\d{8}$/, {
    message: "Please provide a valid Bangladeshi mobile number",
  })
  phone: string;

  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsOptional()
  email?: string;

  @IsString()
  @MinLength(6, { message: "Password must be at least 6 characters long" })
  @IsNotEmpty({ message: "Password field is required" })
  password: string;
}
