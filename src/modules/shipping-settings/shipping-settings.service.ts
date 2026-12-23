import { Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { UpdateShippingSettingDto } from "./dto/update-shipping-setting.dto";

// Default shipping zones applied when no settings exist yet
const DEFAULT_SHIPPING_ZONES = [
  { id: 1, zone: "Dhaka", inside: 60, outside: 120, subcity: 100 },
];

@Injectable()
export class ShippingSettingsService {
  constructor(private prisma: PrismaService) {}

  async getSettings() {
    let settings = await this.prisma.globalSetting.findFirst();

    if (!settings) {
      settings = await this.prisma.globalSetting.create({
        data: {
          default_shipping_fee: 0,
          courier_config: {
            zones: DEFAULT_SHIPPING_ZONES,
          },
        },
      });
    }

    // If existing record has empty/old courier_config, migrate to zones format
    const config = settings.courier_config as Record<string, any>;
    if (!config || !config.zones) {
      settings = await this.prisma.globalSetting.update({
        where: { id: settings.id },
        data: {
          courier_config: {
            zones: DEFAULT_SHIPPING_ZONES,
          },
        },
      });
    }

    return settings;
  }

  async updateSettings(dto: UpdateShippingSettingDto) {
    const settings = await this.getSettings();

    return this.prisma.globalSetting.update({
      where: { id: settings.id },
      data: {
        ...(dto.default_shipping_fee !== undefined && {
          default_shipping_fee: dto.default_shipping_fee,
        }),
        ...(dto.courier_config !== undefined && {
          courier_config: dto.courier_config,
        }),
      },
    });
  }
}
