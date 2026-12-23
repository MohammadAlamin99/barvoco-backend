import { Controller, Get, Post, Body, UseGuards, Patch } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { SmsSettingsService } from "./sms-settings.service";
import {
  SaveSmsProviderDto,
  SendTestSmsDto,
  UpdateSmsSettingsDto,
} from "./dto/update-sms-settings.dto";

@Controller("admin/sms-settings")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class SmsSettingsController {
  constructor(private readonly service: SmsSettingsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async getSettings() {
    return this.service.getSettings();
  }

  @Post()
  @Roles(UserRole.ADMIN)
  async updateSettings(@Body() dto: UpdateSmsSettingsDto) {
    return this.service.updateSettings(dto);
  }

  @Patch("provider")
  @Roles(UserRole.ADMIN)
  async saveProviderCredentials(@Body() dto: SaveSmsProviderDto) {
    return this.service.saveProviderCredentials(dto);
  }

  @Post("send-test")
  @Roles(UserRole.ADMIN)
  async sendTestSms(@Body() dto: SendTestSmsDto) {
    return this.service.sendTestSms(dto);
  }
}
