import { Controller, Get, Query, UseGuards, Patch, Body } from "@nestjs/common";
import { InventoryService } from "./inventory.service";
import { InventoryQueryDto } from "./dto/inventory-query.dto";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";

@Controller("inventory")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get("dashboard")
  @Roles(UserRole.ADMIN)
  async getDashboard(@Query() query: InventoryQueryDto) {
    return await this.inventoryService.getInventoryDashboard(query);
  }

  @Patch("threshold")
  @Roles(UserRole.ADMIN)
  async updateThreshold(@Body("threshold") threshold: number) {
    return await this.inventoryService.updateGlobalThreshold(threshold);
  }
}
