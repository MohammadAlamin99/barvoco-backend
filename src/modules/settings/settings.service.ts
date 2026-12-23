import { Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { UpdateSettingsDto } from "./dto/update-settings.dto";
import { GlobalSettings, Prisma } from "@prisma/client";

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async getSettings(): Promise<GlobalSettings> {
    return await this.prisma.globalSettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    });
  }

  async updateSettings(dto: UpdateSettingsDto) {
    const existing = await this.getSettings();

    const updatePayload: Prisma.GlobalSettingsUpdateInput = {
      ...dto,
      primary_logo:
        dto.primary_logo !== undefined
          ? dto.primary_logo
          : existing.primary_logo,
      header_logo:
        dto.header_logo !== undefined ? dto.header_logo : existing.header_logo,
      footer_logo:
        dto.footer_logo !== undefined ? dto.footer_logo : existing.footer_logo,
      favicon: dto.favicon !== undefined ? dto.favicon : existing.favicon,
      invoice_logo:
        dto.invoice_logo !== undefined
          ? dto.invoice_logo
          : existing.invoice_logo,

      chat_support: (dto.chat_support !== undefined
        ? {
            ...((existing.chat_support as Record<string, unknown>) || {}),
            ...((dto.chat_support as Record<string, unknown>) || {}),
          }
        : existing.chat_support) as Prisma.InputJsonValue,
      site_toggles: (dto.site_toggles !== undefined
        ? {
            ...((existing.site_toggles as Record<string, unknown>) || {}),
            ...((dto.site_toggles as Record<string, unknown>) || {}),
          }
        : existing.site_toggles) as Prisma.InputJsonValue,
      theme_colors: (dto.theme_colors !== undefined
        ? {
            ...((existing.theme_colors as Record<string, unknown>) || {}),
            ...((dto.theme_colors as Record<string, unknown>) || {}),
          }
        : existing.theme_colors) as Prisma.InputJsonValue,
      social_links: (dto.social_links !== undefined
        ? dto.social_links
        : existing.social_links) as Prisma.InputJsonValue,
      offers: (dto.offers !== undefined
        ? dto.offers
        : existing.offers) as Prisma.InputJsonValue,
    };

    return await this.prisma.globalSettings.upsert({
      where: { id: 1 },
      update: updatePayload,
      create: {
        id: 1,
        ...(updatePayload as Prisma.GlobalSettingsCreateInput),
      },
    });
  }
}
