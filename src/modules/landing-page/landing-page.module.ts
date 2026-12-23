import { Module } from "@nestjs/common";
import { LandingPageController } from "./landing-page.controller";
import { LandingPageService } from "./landing-page.service";
// import { PrismaService } from 'src/prisma/prisma.service';

@Module({
  controllers: [LandingPageController],
  providers: [LandingPageService],
})
export class LandingPageModule {}
