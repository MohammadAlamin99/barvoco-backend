import { Body, Controller, Get, Patch } from "@nestjs/common";
import { PaymentSettingsService } from "./payment-settings.service";
import { UpdatePaymentSettingsDto } from "./dto/update-payment-settings.dto";

@Controller("payment-settings")
export class PaymentSettingsController {
  constructor(
    private readonly paymentSettingsService: PaymentSettingsService,
  ) {}

  @Get("public")
  async getPublicSettings() {
    return await this.paymentSettingsService.getPublicSettings();
  }

  @Get()
  async getSettings() {
    return await this.paymentSettingsService.getSettings();
  }

  @Patch()
  async updateSettings(@Body() dto: UpdatePaymentSettingsDto) {
    return await this.paymentSettingsService.updateSettings(dto);
  }
}
