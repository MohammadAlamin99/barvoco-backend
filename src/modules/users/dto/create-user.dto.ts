import {
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from "class-validator";

export enum UserRole {
  CUSTOMER = "CUSTOMER",
  MANAGER = "MANAGER",
  ADMIN = "ADMIN",
}

export class CreateUserDto {
  @IsString()
  @IsNotEmpty({ message: "Name is required" })
  name: string;

  @IsString()
  @IsNotEmpty({ message: "Phone number is required for login" })
  phone: string;

  @IsString()
  @MinLength(6, {
    message: "Password must be at least 6 characters long",
  })
  password: string;

  @IsEmail({}, { message: "Invalid email address" })
  @IsOptional()
  email?: string;

  @IsOptional()
  @IsEnum(UserRole, {
    message: "Role must be CUSTOMER, MANAGER, or ADMIN",
  })
  role?: UserRole;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}
