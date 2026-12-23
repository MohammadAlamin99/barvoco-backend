import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { Roles } from "src/common/decorators/roles.decorator";
import { PermissionsGuard } from "src/common/guards/permissions.guard";
import { RolesGuard } from "src/common/guards/roles.guard";
import { AnalyticsQueryDto } from "./dto/analytics-query.dto";
import { AnalyticsService } from "./analytics.service";

@Controller("admin/analytics")
@Roles(UserRole.ADMIN, UserRole.MANAGER)
@CheckPermissions("dashboard_view")
@UseGuards(AuthGuard("jwt"), RolesGuard, PermissionsGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get("summary")
  getSummary(@Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getSummary(query);
  }
}
