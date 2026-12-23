import { Controller, Get, Post, Body, UseGuards } from "@nestjs/common";
import { ChatSettingsService } from "./chat-settings.service";
import { UpdateChatSettingsDto } from "./dto/update-chat-settings.dto";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";

@Controller("admin/chat-settings")
export class ChatSettingsController {
  constructor(private readonly service: ChatSettingsService) {}

  @Get()
  async getSettings() {
    return this.service.getSettings();
  }

  @Post()
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @Roles(UserRole.ADMIN)
  async updateSettings(@Body() dto: UpdateChatSettingsDto) {
    return this.service.updateSettings(dto);
  }
}
