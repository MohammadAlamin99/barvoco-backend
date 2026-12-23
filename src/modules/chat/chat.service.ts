import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { SendMessageDto } from "./dto/send-message.dto";
import { UserRole } from "@prisma/client";

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  // 🚀 UPDATED: Admins automatically pass validation checks for any room layout channel
  async validateParticipant(
    conversationId: string,
    userId: string,
    role?: string,
  ) {
    if (role === UserRole.ADMIN || role === "ADMIN") {
      return true;
    }

    const participant = await this.prisma.conversationParticipant.findFirst({
      where: {
        conversation_id: conversationId,
        user_id: userId,
      },
    });

    return !!participant;
  }

  async getAllRoomsForAdmin() {
    // Fetch ALL conversations in the system to populate the admin's master dashboard list
    const conversations = await this.prisma.conversation.findMany({
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                phone: true,
                avatar: true,
                role: true,
              },
            },
          },
        },
        messages: {
          orderBy: { created_at: "desc" },
        },
      },
      orderBy: {
        // Fallback to created_at if updated_at isn't a column on your table
        created_at: "desc",
      },
    });

    return conversations.map((conv) => {
      // 1. Look for a standard customer participant first
      const customerPart = conv.participants.find(
        (p) => p.user?.role !== "ADMIN",
      );
      // 2. Fallback to the first available participant (the admin themselves in a self-chat)
      const fallbackPart = conv.participants[0];

      const activeUser = customerPart?.user || fallbackPart?.user;
      const lastMsg = conv.messages[0];

      // Determine if this is an internal self-chat room
      const isSelfChat = !customerPart;

      let unreadCount = 0;
      // Self-chats are forced to 0 unread messages automatically
      if (!isSelfChat && activeUser) {
        unreadCount = conv.messages.filter(
          (m) => m.sender_id === activeUser.id && m.is_read === false,
        ).length;
      }

      return {
        id: conv.id,
        // Displays the admin's actual profile details if it's a self-chat note stream
        customerName: isSelfChat
          ? `${activeUser?.name || "Admin"} (You)`
          : activeUser?.name || "Customer User",
        customerPhone: activeUser?.phone || "No Phone Registered",
        // Passes the real avatar path string down to the frontend sidebar list layout
        avatar: activeUser?.avatar || null,
        lastMessage: lastMsg
          ? lastMsg.text || "[Attachment]"
          : "Staged room connection",
        unreadCount: unreadCount,
      };
    });
  }

  async getOrCreateConversationForUser(userId: string) {
    const existingParticipant =
      await this.prisma.conversationParticipant.findFirst({
        where: { user_id: userId },
        include: { conversation: true },
      });

    if (existingParticipant) {
      return existingParticipant.conversation_id;
    }

    const newConversation = await this.prisma.conversation.create({
      data: {
        participants: {
          create: { user_id: userId },
        },
      },
    });

    return newConversation.id;
  }

  async getMessagesByConversation(conversationId: string) {
    // When messages are requested for a thread, mark all customer messages as read in the DB
    await this.prisma.message.updateMany({
      where: {
        conversation_id: conversationId,
        is_read: false,
        sender: {
          role: { not: "ADMIN" },
        },
      },
      data: {
        is_read: true,
      },
    });

    return this.prisma.message.findMany({
      where: { conversation_id: conversationId },
      orderBy: { created_at: "asc" },
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            avatar: true,
            role: true,
          },
        },
      },
    });
  }

  async saveMessage(
    dto: SendMessageDto,
    senderId: string,
    senderRole?: string,
  ) {
    if (!dto.text && (!dto.attachments || dto.attachments.length === 0)) {
      throw new BadRequestException("Message must contain text or attachment");
    }
    const isSenderAdmin = senderRole === "ADMIN" || senderRole === "admin";

    const savedMessage = await this.prisma.message.create({
      data: {
        conversation_id: dto.conversationId,
        sender_id: senderId,
        text: dto.text || null,
        attachments: dto.attachments ? (dto.attachments as any) : undefined,
        is_read: isSenderAdmin ? true : false,
      },
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            avatar: true,
            role: true,
          },
        },
      },
    });

    // 🚀 NOTIFICATION MODULE LOGIC TRIGGER COMPLETELY STRIPPED FROM THIS MODULE ENGINE
    return savedMessage;
  }
}
