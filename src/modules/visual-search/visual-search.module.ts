import { Module } from "@nestjs/common";
import { PrismaModule } from "src/prisma/prisma.module";
import { VisualSearchController } from "./visual-search.controller";
import { VisualSearchService } from "./visual-search.service";

@Module({
  imports: [PrismaModule],
  controllers: [VisualSearchController],
  providers: [VisualSearchService],
  exports: [VisualSearchService],
})
export class VisualSearchModule {}
