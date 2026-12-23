import { IsString, IsNotEmpty } from "class-validator";

export class MergeCartDto {
  @IsString()
  @IsNotEmpty()
  guestId: string;
}
