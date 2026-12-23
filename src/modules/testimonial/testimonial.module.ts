import { Module } from "@nestjs/common";
import { CacheModule } from "@nestjs/cache-manager";
import { PrismaModule } from "src/prisma/prisma.module";
import { TestimonialsController } from "./testimonial.controller";
import { TestimonialsService } from "./testimonial.service";

@Module({
  imports: [PrismaModule, CacheModule.register()],
  controllers: [TestimonialsController],
  providers: [TestimonialsService],
  exports: [TestimonialsService],
})
export class TestimonialsModule {}
