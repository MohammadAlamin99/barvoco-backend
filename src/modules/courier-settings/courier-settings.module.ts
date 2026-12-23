import { Module } from "@nestjs/common";
import { PrismaModule } from "src/prisma/prisma.module";
import { HttpModule } from "@nestjs/axios";
import { CourierSettingsController } from "./courier-settings.controller";
import { CourierSettingsService } from "./courier-settings.service";

@Module({
  imports: [PrismaModule, HttpModule],
  controllers: [CourierSettingsController],
  providers: [CourierSettingsService],
  exports: [CourierSettingsService],
})
export class CourierSettingsModule {}
