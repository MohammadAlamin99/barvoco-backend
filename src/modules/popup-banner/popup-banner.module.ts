import { Module } from "@nestjs/common";
import { PopupBannerService } from "./popup-banner.service";
import { PopupBannerController } from "./popup-banner.controller";
import { PrismaModule } from "src/prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  controllers: [PopupBannerController],
  providers: [PopupBannerService],
})
export class PopupBannerModule {}
