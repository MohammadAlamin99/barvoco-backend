import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { DashboardService } from "./dashboard.service";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { PermissionsGuard } from "src/common/guards/permissions.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("admin/dashboard")
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  /**
   * Main Dashboard Stats
   * Includes: Overview, Lifecycle, Charts, and Top 6 Best Sellers
   */
  @Get("statistics")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @CheckPermissions("dashboard_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard, PermissionsGuard)
  async getStats(
    @Query("filter") filter: string = "month",
    @Query("customDate") customDate?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    return await this.dashboardService.getAdminAnalytics(
      filter,
      customDate,
      startDate,
      endDate,
    );
  }

  /**
   * Paginated Product Sell Report
   * Use this for the "Product Analytics" or "Full Report" table
   */
  @Get("sell-report")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async getSellReport(
    @Query("page") page: string = "1",
    @Query("limit") limit: string = "10",
    @Query("filter") filter?: string,
    @Query("customDate") customDate?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
  ) {
    // Converting string queries to numbers for the service
    const pageNumber = parseInt(page, 10) || 1;
    const limitNumber = parseInt(limit, 10) || 10;

    return await this.dashboardService.getPaginatedSellsReport(
      pageNumber,
      limitNumber,
      filter,
      customDate,
      startDate,
      endDate,
    );
  }

  /**
   * 🌐 Storefront Visitor Stats — Public (no auth)
   * Used by the store front page to show: Online Now, Today Visitors, Total Visitors
   */
  @Get("visitor-stats")
  async getVisitorStats() {
    return await this.dashboardService.getStorefrontVisitorStats();
  }
}
