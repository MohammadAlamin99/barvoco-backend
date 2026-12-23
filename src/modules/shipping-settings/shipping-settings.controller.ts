import { Controller, Get, Body, Patch, UseGuards } from "@nestjs/common";
import { ShippingSettingsService } from "./shipping-settings.service";
import { UpdateShippingSettingDto } from "./dto/update-shipping-setting.dto";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("shipping-settings")
export class ShippingSettingsController {
  constructor(private readonly service: ShippingSettingsService) {}

  @Get()
  getSettings() {
    return this.service.getSettings();
  }

  @Patch()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("settings_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(@Body() dto: UpdateShippingSettingDto) {
    return this.service.updateSettings(dto);
  }
}
