import { Body, Controller, Get, Post } from "@nestjs/common";
import { WooCommerceSyncService } from "./woocommerce-sync.service";
import { StartSyncDto } from "./dto/start-sync.dto";

@Controller("woocommerce-sync")
export class WooCommerceSyncController {
  constructor(private readonly syncService: WooCommerceSyncService) {}

  @Post("start")
  async startSync(@Body() dto: StartSyncDto) {
    return this.syncService.startSync(dto);
  }

  @Get("status")
  async getStatus() {
    return this.syncService.getStatus();
  }

  @Post("stop")
  async stopSync() {
    return this.syncService.cancelSync();
  }

  @Post("clean-descriptions")
  async cleanDescriptions() {
    return this.syncService.cleanExistingDescriptions();
  }

  @Post("sync-variants")
  async syncVariants(@Body() dto: StartSyncDto) {
    return this.syncService.startVariantsSync(dto);
  }
}
