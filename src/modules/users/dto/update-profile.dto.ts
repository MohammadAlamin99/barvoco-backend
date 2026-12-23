import { IsString, IsNotEmpty, IsEmail, IsOptional } from "class-validator";

export class UpdateProfileDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  primaryAddress?: string;
}

export class AddAddressDto {
  @IsString()
  @IsNotEmpty()
  address: string;
}
