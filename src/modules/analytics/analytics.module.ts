import { Module } from "@nestjs/common";
import { AnalyticsController } from "./analytics.controller";
import { AnalyticsService } from "./analytics.service";
import { GoogleAnalyticsService } from "./google-analytics.service";
import { VisitorMiddleware } from "./visitor.middleware";
import { PrismaModule } from "src/prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, GoogleAnalyticsService, VisitorMiddleware],
  exports: [AnalyticsService, GoogleAnalyticsService],
})
export class AnalyticsModule {}
