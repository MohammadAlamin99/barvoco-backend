import { Module } from "@nestjs/common";
import { ChatSettingsController } from "./chat-settings.controller";
import { ChatSettingsService } from "./chat-settings.service";
import { PrismaModule } from "../../prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  controllers: [ChatSettingsController],
  providers: [ChatSettingsService],
})
export class ChatSettingsModule {}
