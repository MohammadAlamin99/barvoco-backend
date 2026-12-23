import { Module } from "@nestjs/common";
import { ProductsController } from "./products.controller";
import { ProductsWriteService } from "./products-write.service";
import { ProductsReadService } from "./products-read.service";
import { ProductsBulkService } from "./products-bulk.service";
import { PrismaModule } from "src/prisma/prisma.module";
import { ProductVariantService } from "./product-variant.service";
import { ProductTransferService } from "./product-transfer.service";
import { CampaignsModule } from "../campaigns/campaigns.module";
import { FilterProductService } from "./filter-product.service";
import { AuditLogsModule } from "../audit-logger/audit-logs.module";
import { OrdersModule } from "../orders/orders.module";

@Module({
  imports: [PrismaModule, CampaignsModule, AuditLogsModule, OrdersModule],
  controllers: [ProductsController],
  providers: [
    ProductsWriteService,
    ProductsReadService,
    ProductsBulkService,
    ProductVariantService,
    ProductTransferService,
    FilterProductService,
  ],
  exports: [
    ProductsWriteService,
    ProductsReadService,
    ProductsBulkService,
    ProductVariantService,
    ProductTransferService,
    FilterProductService,
  ],
})
export class ProductsModule {}
