import { Module } from "@nestjs/common";
import { TagsService } from "./tags.service";
import { TagsController } from "./tags.controller";
import { PrismaModule } from "src/prisma/prisma.module";
import { CampaignsModule } from "../campaigns/campaigns.module";

@Module({
  imports: [PrismaModule, CampaignsModule],
  controllers: [TagsController],
  providers: [TagsService],
  exports: [TagsService],
})
export class TagsModule {}
