import { Module } from "@nestjs/common";
import { PrismaModule } from "src/prisma/prisma.module";
import { AnalyticsModule } from "src/modules/analytics/analytics.module";
import { MarketingIntegrationsController } from "./marketing-integrations.controller";
import { MarketingIntegrationsService } from "./marketing-integrations.service";

@Module({
  imports: [PrismaModule, AnalyticsModule],
  controllers: [MarketingIntegrationsController],
  providers: [MarketingIntegrationsService],
  exports: [MarketingIntegrationsService],
})
export class MarketingIntegrationsModule {}
