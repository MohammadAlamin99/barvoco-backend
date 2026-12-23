import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { ChatGateway } from "./chat.gateway";
import { ChatService } from "./chat.service";
import { ChatAttachmentController } from "./chat-attachment.controller";
import { ChatConversationController } from "./chat-conversation.controller";

@Module({
  imports: [PrismaModule, AuthModule, JwtModule],
  controllers: [ChatAttachmentController, ChatConversationController],
  providers: [ChatGateway, ChatService],
  exports: [ChatGateway, ChatService],
})
export class ChatModule {}
