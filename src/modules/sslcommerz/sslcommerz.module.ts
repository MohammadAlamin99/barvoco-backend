import { Module, forwardRef } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaModule } from "src/prisma/prisma.module";
import { NotificationModule } from "src/modules/notification/notification.module";
import { OrdersModule } from "src/modules/orders/orders.module";
import { SslCommerzController } from "./sslcommerz.controller";
import { SslCommerzService } from "./sslcommerz.service";

@Module({
  imports: [
    PrismaModule,
    ConfigModule,
    NotificationModule,
    forwardRef(() => OrdersModule),
  ],
  controllers: [SslCommerzController],
  providers: [SslCommerzService],
  exports: [SslCommerzService],
})
export class SslCommerzModule {}
