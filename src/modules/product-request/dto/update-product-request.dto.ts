import { IsIn, IsOptional, IsString } from "class-validator";

export class UpdateProductRequestDto {
  @IsOptional()
  @IsIn(["PENDING", "CONTACTED", "COMPLETED", "CANCELLED"], {
    message: "Status must be PENDING, CONTACTED, COMPLETED, or CANCELLED",
  })
  status?: string;

  @IsOptional()
  @IsString()
  admin_note?: string;
}
