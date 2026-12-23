import { Controller, Get, Post, Body, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { EmailSettingsService } from "./email-settings.service";
import {
  SendTestEmailDto,
  UpdateEmailSettingsDto,
} from "./dto/update-email-settings.dto";

@Controller("admin/email-settings")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class EmailSettingsController {
  constructor(private readonly service: EmailSettingsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  async getSettings() {
    return this.service.getSettings();
  }

  @Post()
  @Roles(UserRole.ADMIN)
  async updateSettings(@Body() dto: UpdateEmailSettingsDto) {
    return this.service.updateSettings(dto);
  }

  @Post("test")
  @Roles(UserRole.ADMIN)
  async sendTestEmail(@Body() dto: SendTestEmailDto) {
    return this.service.sendTestEmail(dto);
  }
}
