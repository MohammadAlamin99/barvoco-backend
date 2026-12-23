import { Module } from "@nestjs/common";
import { ReviewsWriteService } from "./services/reviews-write.service";
import { ReviewsReadService } from "./services/reviews-read.service";
// import { PrismaService } from 'src/prisma/prisma.service';
import { ReviewsController } from "./review.controller";
import { NotificationModule } from "../notification/notification.module";

@Module({
  // 🚀 FIXED: NotificationModule belongs in 'imports'
  imports: [NotificationModule],
  controllers: [ReviewsController],
  providers: [ReviewsWriteService, ReviewsReadService],
  exports: [ReviewsWriteService, ReviewsReadService],
})
export class ReviewsModule {}
