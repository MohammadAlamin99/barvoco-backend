// src/modules/notification/notification.module.ts

import { Module, forwardRef } from "@nestjs/common";
import { NotificationService } from "./notification.service";
import { NotificationController } from "./notification.controller";
import { ChatModule } from "../chat/chat.module";

@Module({
  imports: [forwardRef(() => ChatModule)],
  controllers: [NotificationController],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationModule {}
