import { IsNotEmpty, IsString, Matches } from "class-validator";

export class LoginDto {
  @IsString()
  @IsNotEmpty({ message: "Phone number is required for login" })
  @Matches(/^(\+88)?01[3-9]\d{8}$/, {
    message: "Please provide a valid Bangladeshi phone number",
  })
  phone: string;

  @IsString()
  @IsNotEmpty({ message: "Password is required" })
  password: string;
}
