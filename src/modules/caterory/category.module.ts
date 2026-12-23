import { Module } from "@nestjs/common";
// import { PrismaService } from 'src/prisma/prisma.service';
import { CategoriesController } from "./category.controller";
import { CategoriesService } from "./category.service";

@Module({
  controllers: [CategoriesController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
