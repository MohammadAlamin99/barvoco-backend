import { Module } from "@nestjs/common";
import { ShippingSettingsController } from "./shipping-settings.controller";
import { ShippingSettingsService } from "./shipping-settings.service";
import { PrismaModule } from "src/prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  controllers: [ShippingSettingsController],
  providers: [ShippingSettingsService],
})
export class ShippingSettingsModule {}
