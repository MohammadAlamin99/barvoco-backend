import { EmailSettingsModule } from "../email-settings/email-settings.module";
import { Module } from "@nestjs/common";
import { OrdersController } from "./orders.controller";
import { PrismaModule } from "src/prisma/prisma.module";
import { OrdersWriteService } from "./services/orders.write.service";
import { OrdersUpdateService } from "./services/order.update.service";
import { OrdersReadService } from "./services/order.read.service";
import { InvoiceEditService } from "./services/invoice-edit.service";
import { HttpModule } from "@nestjs/axios";
import { CourierService } from "./services/courier.service";
import { GeographySyncService } from "./services/geography-sync.service";
import { NotificationModule } from "../notification/notification.module";
import { OrdersCacheService } from "./services/orders-cache.service";
import { AuditLogsModule } from "../audit-logger/audit-logs.module";
import { OrdersDeleteService } from "./services/order.delete.service";

@Module({
  imports: [
    PrismaModule,
    HttpModule,
    NotificationModule,
    AuditLogsModule,
    EmailSettingsModule,
  ],
  controllers: [OrdersController],
  providers: [
    OrdersWriteService,
    OrdersUpdateService,
    OrdersReadService,
    InvoiceEditService,
    OrdersCacheService,
    CourierService,
    GeographySyncService,
    OrdersDeleteService,
  ],
  exports: [OrdersWriteService],
})
export class OrdersModule {}
