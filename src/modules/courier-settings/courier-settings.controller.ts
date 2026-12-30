import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { CourierSettingsService } from "./courier-settings.service";
import { UpdateCourierSettingsDto } from "./dto/update-courier-settings.dto";

@Controller("courier-settings")
export class CourierSettingsController {
  constructor(
    private readonly courierSettingsService: CourierSettingsService,
  ) {}

  @Get()
  async getSettings() {
    return await this.courierSettingsService.getSettings();
  }

  @Get("active")
  async getActiveCouriers() {
    return await this.courierSettingsService.getActiveCouriers();
  }

  @Patch()
  async updateSettings(@Body() dto: UpdateCourierSettingsDto) {
    return await this.courierSettingsService.updateSettings(dto);
  }

  @Post("test-connection/:provider")
  async testConnection(
    @Param("provider") provider: string,
    @Body() payload: any,
  ) {
    return await this.courierSettingsService.testConnection(provider, payload);
  }
}
