import { Module } from "@nestjs/common";
import { HttpModule } from "@nestjs/axios";
import { IncompleteOrdersController } from "./incomplete-orders.controller";
import { IncompleteOrdersWriteService } from "./services/incomplete-orders-write.service";
import { IncompleteOrdersReadService } from "./services/incomplete-orders-read.service";
import { OrdersModule } from "../orders/orders.module";
// import { PrismaService } from 'src/prisma/prisma.service';

@Module({
  imports: [HttpModule, OrdersModule],
  controllers: [IncompleteOrdersController],
  providers: [
    IncompleteOrdersWriteService,
    IncompleteOrdersReadService,
  ],
  exports: [IncompleteOrdersWriteService],
})
export class IncompleteOrdersModule {}
