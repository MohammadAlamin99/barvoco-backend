import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { BusinessReportService } from "./business-report.service";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { ReportQueryDto } from "./dto/report-query.dto";

@Controller("admin/business-report")
export class BusinessReportController {
  constructor(private readonly reportService: BusinessReportService) {}

  @Get("summary")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async getSummary(@Query() query: ReportQueryDto) {
    return await this.reportService.getSummary(query.filter);
  }
}
