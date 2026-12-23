import { Module } from "@nestjs/common";
import { ProductRequestController } from "./product-request.controller";
import { ProductRequestService } from "./product-request.service";
import { PrismaModule } from "src/prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  controllers: [ProductRequestController],
  providers: [ProductRequestService],
  exports: [ProductRequestService],
})
export class ProductRequestModule {}
