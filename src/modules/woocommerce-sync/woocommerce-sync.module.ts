import { Module } from "@nestjs/common";
import { WooCommerceSyncController } from "./woocommerce-sync.controller";
import { WooCommerceSyncService } from "./woocommerce-sync.service";
import { PrismaModule } from "src/prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  controllers: [WooCommerceSyncController],
  providers: [WooCommerceSyncService],
  exports: [WooCommerceSyncService],
})
export class WooCommerceSyncModule {}
