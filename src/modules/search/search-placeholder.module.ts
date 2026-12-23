import { Module } from "@nestjs/common";
import { SearchPlaceholderService } from "./search-placeholder.service";
import { SearchPlaceholderController } from "./search-placeholder.controller";
import { PrismaModule } from "src/prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  controllers: [SearchPlaceholderController],
  providers: [SearchPlaceholderService],
})
export class SearchPlaceholderModule {}
