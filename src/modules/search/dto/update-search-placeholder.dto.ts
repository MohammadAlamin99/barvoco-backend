import { PartialType } from "@nestjs/mapped-types";
import { CreateSearchPlaceholderDto } from "./create-search-placeholder.dto";

export class UpdateSearchPlaceholderDto extends PartialType(
  CreateSearchPlaceholderDto,
) {}
