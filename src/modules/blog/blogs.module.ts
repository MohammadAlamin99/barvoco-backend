import { Module } from "@nestjs/common";
import { BlogsController } from "./blogs.controller";
import { PrismaModule } from "src/prisma/prisma.module";
import { BlogsService } from "./services/blogs.service";

@Module({
  imports: [PrismaModule],
  controllers: [BlogsController],
  providers: [BlogsService],
})
export class BlogsModule {}
