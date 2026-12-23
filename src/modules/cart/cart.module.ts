import { Module } from "@nestjs/common";
import { CartController } from "./cart.controller";
import { CartService } from "./cart.service";
import { PrismaModule } from "src/prisma/prisma.module";
import { CampaignsModule } from "../campaigns/campaigns.module";

@Module({
  imports: [PrismaModule, CampaignsModule],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
