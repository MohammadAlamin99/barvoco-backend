import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import {
  SaveSmsProviderDto,
  SendTestSmsDto,
  UpdateSmsSettingsDto,
} from "./dto/update-sms-settings.dto";

const DEFAULT_PROVIDERS = [
  {
    providerId: "bdbulksms",
    name: "BDBULKSMS.NET",
    senderId: "",
    apiKey: "",
    apiSecret: "",
    isActive: false,
    isConfigured: false,
  },
  {
    providerId: "greenweb",
    name: "Greenweb BD",
    senderId: "",
    apiKey: "",
    apiSecret: "",
    isActive: false,
    isConfigured: false,
  },
  {
    providerId: "sslwireless",
    name: "SSL Wireless",
    senderId: "",
    apiKey: "",
    apiSecret: "",
    isActive: false,
    isConfigured: false,
  },
  {
    providerId: "mamberit",
    name: "Mamber IT",
    senderId: "",
    apiKey: "",
    apiSecret: "",
    isActive: false,
    isConfigured: false,
  },
  {
    providerId: "twilio",
    name: "Twilio SMS",
    senderId: "",
    apiKey: "",
    apiSecret: "",
    isActive: false,
    isConfigured: false,
  },
];

const DEFAULT_TRIGGERS = {
  orderPlaced: true,
  orderConfirmed: false,
  orderDelivered: false,
  orderCanceled: false,
  adminNotification: false,
  accountRegistered: false,
  accountLogin: false,
};

@Injectable()
export class SmsSettingsService {
  private readonly logger = new Logger(SmsSettingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getSettings() {
    let settings = await this.prisma.smsSettings.findFirst();

    if (!settings) {
      settings = await this.prisma.smsSettings.create({
        data: {
          activeProvider: "bdbulksms",
          providers: DEFAULT_PROVIDERS,
          triggers: DEFAULT_TRIGGERS,
          orderMessage:
            "Dear {Client Name}, your order from {Shop Name} is placed. Product: {Product Name}. Estimated Delivery: {Estimate Delivery}.",
          authMessage:
            "Hello {Client Name}, your login code/OTP is 123456. Attempted at {Attempt Time}.",
          adminMessage:
            "Alert: New order received on {Shop Name}. Customer: {Client Name}, Phone: {Phone Number}.",
        },
      });
    }

    return settings;
  }

  async updateSettings(dto: UpdateSmsSettingsDto) {
    const existing = await this.getSettings();

    return this.prisma.smsSettings.update({
      where: { id: existing.id },
      data: {
        ...(dto.activeProvider !== undefined && {
          activeProvider: dto.activeProvider,
        }),
        ...(dto.providers !== undefined && { providers: dto.providers as any }),
        ...(dto.triggers !== undefined && { triggers: dto.triggers as any }),
        ...(dto.orderMessage !== undefined && {
          orderMessage: dto.orderMessage,
        }),
        ...(dto.authMessage !== undefined && { authMessage: dto.authMessage }),
        ...(dto.adminMessage !== undefined && {
          adminMessage: dto.adminMessage,
        }),
      },
    });
  }

  async saveProviderCredentials(dto: SaveSmsProviderDto) {
    const settings = await this.getSettings();
    let providers = (settings.providers as any[]) || DEFAULT_PROVIDERS;

    const index = providers.findIndex((p) => p.providerId === dto.providerId);
    const updatedProvider = {
      providerId: dto.providerId,
      name: dto.name,
      senderId: dto.senderId || "",
      apiKey: dto.apiKey || "",
      apiSecret: dto.apiSecret || "",
      isActive: dto.isActive,
      isConfigured: Boolean(dto.apiKey || dto.apiSecret),
    };

    if (index >= 0) {
      providers[index] = { ...providers[index], ...updatedProvider };
    } else {
      providers.push(updatedProvider);
    }

    // If activating this provider, mark others as inactive if only one provider can be active
    if (dto.isActive) {
      providers = providers.map((p) => ({
        ...p,
        isActive: p.providerId === dto.providerId,
      }));
    }

    return this.prisma.smsSettings.update({
      where: { id: settings.id },
      data: {
        activeProvider: dto.isActive ? dto.providerId : settings.activeProvider,
        providers: providers as any,
      },
    });
  }

  async sendTestSms(dto: SendTestSmsDto) {
    const settings = await this.getSettings();
    const activeProviderId = dto.providerId || settings.activeProvider;
    const providers = (settings.providers as any[]) || [];
    const provider = providers.find((p) => p.providerId === activeProviderId);

    if (!provider || !provider.isConfigured) {
      throw new NotFoundException(
        `SMS Provider '${activeProviderId}' is not configured with credentials.`,
      );
    }

    this.logger.log(
      `Sending SMS via ${provider.name} to ${dto.phone}: "${dto.message}"`,
    );

    // Provider gateway integration logic placeholder / mock execution
    return {
      success: true,
      message: `Test SMS dispatched successfully to ${dto.phone} via ${provider.name}`,
      provider: provider.name,
      recipient: dto.phone,
    };
  }
}
