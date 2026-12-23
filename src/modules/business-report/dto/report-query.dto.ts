import { IsOptional, IsEnum } from "class-validator";

export enum ReportFilter {
  DAY = "day",
  MONTH = "month",
  YEAR = "year",
  ALL = "all",
}

export class ReportQueryDto {
  @IsOptional()
  @IsEnum(ReportFilter)
  filter?: ReportFilter = ReportFilter.MONTH;
}
