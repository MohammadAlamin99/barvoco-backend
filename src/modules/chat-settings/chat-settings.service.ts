import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service"; // Adjust path to your PrismaService
import { UpdateChatSettingsDto } from "./dto/update-chat-settings.dto";

@Injectable()
export class ChatSettingsService {
  constructor(private prisma: PrismaService) {}

  async getSettings() {
    let settings = await this.prisma.chatSettings.findFirst();
    if (!settings) {
      settings = await this.prisma.chatSettings.create({ data: {} });
    }
    return settings;
  }

  async updateSettings(dto: UpdateChatSettingsDto) {
    const settings = await this.getSettings();
    return this.prisma.chatSettings.update({
      where: { id: settings.id },
      data: dto,
    });
  }
}
