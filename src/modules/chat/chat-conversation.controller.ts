import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Req,
  ForbiddenException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Request } from "express";
import { ChatService } from "./chat.service";
import { ChatGateway } from "./chat.gateway";
import { UserRole } from "@prisma/client";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";

interface AuthenticatedRequest extends Request {
  user: { id: string; role: UserRole };
}

@Controller("chat")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class ChatConversationController {
  constructor(
    private readonly chatService: ChatService,
    private readonly chatGateway: ChatGateway,
  ) {}

  @Get("rooms")
  @Roles(UserRole.ADMIN, UserRole.MANAGER) // Staff only
  async getRoomsForAdmin(@Req() req: AuthenticatedRequest) {
    return this.chatService.getAllRoomsForAdmin();
  }

  @Get("conversations/:idOrContext/messages")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN, UserRole.MANAGER) // 🚀 ALLOW ALL
  async getConversationMessages(
    @Param("idOrContext") idOrContext: string,
    @Req() req: AuthenticatedRequest,
  ) {
    const requestingUserId = req.user.id;
    let targetConversationId = idOrContext;

    if (idOrContext === requestingUserId) {
      targetConversationId =
        await this.chatService.getOrCreateConversationForUser(requestingUserId);
    }
    return this.chatService.getMessagesByConversation(targetConversationId);
  }

  @Get("conversations/sync-room")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN, UserRole.MANAGER) // 🚀 ALLOW ALL
  async getMyRoomId(@Req() req: AuthenticatedRequest) {
    const roomId = await this.chatService.getOrCreateConversationForUser(
      req.user.id,
    );
    return { conversationId: roomId };
  }

  @Post("conversations/:id/reply")
  @Roles(UserRole.ADMIN, UserRole.MANAGER) // Staff only
  async adminReply(
    @Param("id") conversationId: string,
    @Body() body: { text: string },
    @Req() req: AuthenticatedRequest,
  ) {
    const savedMessage = await this.chatService.saveMessage(
      { conversationId, text: body.text },
      req.user.id,
      req.user.role,
    );

    if (this.chatGateway.server) {
      this.chatGateway.server
        .to(conversationId)
        .emit("newMessage", savedMessage);
      this.chatGateway.server.emit("newMessage", savedMessage);
    }
    return savedMessage;
  }
}
