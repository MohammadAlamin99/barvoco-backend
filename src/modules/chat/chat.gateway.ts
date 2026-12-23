// import {
//   ConnectedSocket,
//   MessageBody,
//   OnGatewayConnection,
//   OnGatewayDisconnect,
//   SubscribeMessage,
//   WebSocketGateway,
//   WebSocketServer,
//   WsException,
// } from '@nestjs/websockets';
// import { Logger, UsePipes, ValidationPipe } from '@nestjs/common';
// import { JwtService } from '@nestjs/jwt';
// import { Server, Socket } from 'socket.io';
// import { ChatService } from './chat.service';
// import { JoinRoomDto } from './dto/join-room.dto';
// import { SendMessageDto } from './dto/send-message.dto';

// interface JwtPayload {
//   sub: string;
//   role: string;
//   email: string;
//   [key: string]: any;
// }

// interface SocketData {
//   user: {
//     id: string;
//     role: string;
//     email: string;
//   };
// }

// type AuthenticatedSocket = Socket<any, any, any, SocketData>;

// @WebSocketGateway({
//   namespace: '/chat',
//   cors: {
//     // 🔥 CRITICAL: Must list specific allowed origins instead of '*' when credentials flag is active
//     origin: ['http://localhost:3000'],
//     credentials: true,
//   },
// })
// @UsePipes(
//   new ValidationPipe({
//     transform: true,
//     whitelist: true,
//     forbidNonWhitelisted: true,
//   }),
// )
// export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
//   private readonly logger = new Logger(ChatGateway.name);

//   @WebSocketServer()
//   server: Server;

//   constructor(
//     private readonly chatService: ChatService,
//     private readonly jwtService: JwtService,
//   ) {}

//   async handleConnection(client: AuthenticatedSocket) {
//     try {
//       let token: string | null = null;
//       const rawCookies = client.handshake.headers.cookie;
//       const isAdminConnection = client.handshake.query?.isAdmin === 'true';

//       if (rawCookies) {
//         token = this.extractCookieByName(
//           rawCookies,
//           isAdminConnection ? 'admin_token' : 'auth_token',
//         );
//       }

//       if (!token) {
//         const authHeader = (client.handshake.headers.authorization ||
//           client.handshake.auth?.token) as string | undefined;
//         if (authHeader) {
//           token = authHeader.startsWith('Bearer ')
//             ? authHeader.substring(7)
//             : authHeader;
//         }
//       }

//       if (!token) {
//         client.disconnect(true);
//         return;
//       }

//       const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
//         secret: process.env.JWT_ACCESS_SECRET,
//       });

//       client.data.user = {
//         id: payload.sub,
//         role: payload.role,
//         email: payload.email,
//       };

//       // 🚀 NEW: Authenticated admins join a global administrative socket channel group natively
//       if (payload.role === 'ADMIN' || isAdminConnection) {
//         await client.join('admin-global-channel');
//         this.logger.log(
//           `Admin user joined administrative notification stream: ${client.id}`,
//         );
//       }

//       this.logger.log(
//         `Socket successfully synchronized: ${client.id} | Role: ${payload.role}`,
//       );
//     } catch (error) {
//       client.disconnect(true);
//     }
//   }

//   handleDisconnect(client: AuthenticatedSocket) {
//     this.logger.log(`Socket disconnected: ${client.id}`);
//   }

//   @SubscribeMessage('joinRoom')
//   async handleJoinRoom(
//     @MessageBody() dto: JoinRoomDto,
//     @ConnectedSocket() client: AuthenticatedSocket,
//   ) {
//     const userId = client.data.user?.id;
//     const userRole = client.data.user?.role;

//     if (!userId) {
//       throw new WsException('Authentication required');
//     }

//     // Admin bypass flag handles permission validation instantly
//     const canAccess = await this.chatService.validateParticipant(
//       dto.conversationId,
//       userId,
//       userRole,
//     );

//     if (!canAccess) {
//       throw new WsException('Unauthorized access to room');
//     }

//     await client.join(dto.conversationId);
//     return { success: true, roomId: dto.conversationId };
//   }

//   @SubscribeMessage('leaveRoom')
//   async handleLeaveRoom(
//     @MessageBody() dto: JoinRoomDto,
//     @ConnectedSocket() client: AuthenticatedSocket,
//   ) {
//     await client.leave(dto.conversationId);
//     return {
//       success: true,
//       roomId: dto.conversationId,
//     };
//   }

//   @SubscribeMessage('sendMessage')
//   async handleMessage(
//     @MessageBody() dto: SendMessageDto,
//     @ConnectedSocket() client: AuthenticatedSocket,
//   ) {
//     try {
//       const senderId = client.data.user?.id;
//       const senderRole = client.data.user?.role;

//       if (!senderId) {
//         throw new WsException('User session not found');
//       }

//       const savedMessage = await this.chatService.saveMessage(
//         dto,
//         senderId,
//         senderRole,
//       );

//       // A. Standard direct pipeline delivery (Sends to users actively sitting inside this room)
//       this.server.to(dto.conversationId).emit('newMessage', savedMessage);

//       // B. 🚀 CONDITIONAL BROADCAST:
//       // ONLY send to the global admin stream if the message was sent by a CUSTOMER.
//       // If an admin sent it, we DO NOT broadcast it to the global pool, keeping customer screens clean!
//       if (senderRole !== 'ADMIN' && senderRole !== 'admin') {
//         this.server.to('admin-global-channel').emit('newMessage', savedMessage);
//       } else {
//         // If an admin sent it, mirror it back to other online admin managers securely
//         client.to('admin-global-channel').emit('newMessage', savedMessage);
//       }

//       return {
//         success: true,
//         messageId: savedMessage.id,
//       };
//     } catch (error: unknown) {
//       throw new WsException(
//         error instanceof Error ? error.message : 'Failed to send message',
//       );
//     }
//   }

//   @SubscribeMessage('typing')
//   handleTyping(
//     @MessageBody() data: { conversationId: string },
//     @ConnectedSocket() client: AuthenticatedSocket,
//   ) {
//     client.to(data.conversationId).emit('userTyping', {
//       userId: client.data.user.id,
//     });
//   }

//   @SubscribeMessage('stopTyping')
//   handleStopTyping(
//     @MessageBody() data: { conversationId: string },
//     @ConnectedSocket() client: AuthenticatedSocket,
//   ) {
//     client.to(data.conversationId).emit('userStoppedTyping', {
//       userId: client.data.user.id,
//     });
//   }

//   /**
//    * Safe RegExp helper utility to extract named cookie strings inside handshake pipelines
//    */
//   private extractCookieByName(
//     cookieString: string,
//     name: string,
//   ): string | null {
//     const match = cookieString.match(new RegExp('(^| )' + name + '=([^;]+)'));
//     if (match) return decodeURIComponent(match[2]);
//     return null;
//   }
// }

import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from "@nestjs/websockets";
import { Logger, UsePipes, ValidationPipe } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Server, Socket } from "socket.io";
import { ChatService } from "./chat.service";
import { JoinRoomDto } from "./dto/join-room.dto";
import { SendMessageDto } from "./dto/send-message.dto";

interface JwtPayload {
  sub: string;
  role: string;
  email: string;
  [key: string]: any;
}

interface SocketData {
  user: {
    id: string;
    role: string;
    email: string;
  };
}

type AuthenticatedSocket = Socket<any, any, any, SocketData>;

// @WebSocketGateway({
//   namespace: '/chat',
//   cors: {
//     origin: [
//       'http://localhost:3000',
//       'http://abys016dv0k58hnq9zagmys6.187.52.118.253.sslip.io',
//       'http://localhost:3004',
//       process.env.FRONTEND_URL,
//     ].filter(Boolean) as string[],
//     credentials: true,
//   },
// })

@WebSocketGateway({
  namespace: "/chat",
  transports: ["websocket"],
  cors: {
    origin: [
      "http://localhost:3000",
      "http://localhost:3004",
      "http://abys016dv0k58hnq9zagmys6.187.52.118.253.sslip.io",
      process.env.FRONTEND_URL,
    ].filter(Boolean) as string[],
    credentials: true,
  },
})
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: false, // Changed to false to prevent payload key rejections
  }),
)
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly chatService: ChatService,
    private readonly jwtService: JwtService,
  ) {}

  // async handleConnection(client: AuthenticatedSocket) {
  //   try {
  //     let token: string | null = null;
  //     const rawCookies = client.handshake.headers.cookie;

  //     // Read connection intent from query params
  //     const isAdminConnection = client.handshake.query?.isAdmin === 'true';

  //     if (rawCookies) {
  //       token = this.extractCookieByName(
  //         rawCookies,
  //         isAdminConnection ? 'admin_token' : 'auth_token',
  //       );
  //     }

  //     // Fallback to handshake auth payload or Bearer header
  //     if (!token) {
  //       const authHeader = (client.handshake.headers.authorization ||
  //         client.handshake.auth?.token) as string | undefined;
  //       if (authHeader) {
  //         token = authHeader.startsWith('Bearer ')
  //           ? authHeader.substring(7)
  //           : authHeader;
  //       }
  //     }

  //     if (!token) {
  //       this.logger.warn(
  //         `Connection rejected: No token found for socket ${client.id}`,
  //       );
  //       client.disconnect(true);
  //       return;
  //     }

  //     const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
  //       secret: process.env.JWT_ACCESS_SECRET,
  //     });

  //     client.data.user = {
  //       id: payload.sub,
  //       role: payload.role,
  //       email: payload.email,
  //     };

  //     if (payload.role === 'ADMIN' || isAdminConnection) {
  //       await client.join('admin-global-channel');
  //       this.logger.log(
  //         `Admin user joined administrative stream: ${client.id}`,
  //       );
  //     }

  //     this.logger.log(
  //       `Socket synchronized: ${client.id} | Role: ${payload.role}`,
  //     );
  //   } catch (error) {
  //     this.logger.error(
  //       `JWT Verification failed for socket ${client.id}:`,
  //       error,
  //     );
  //     client.disconnect(true);
  //   }
  // }

  // chat.gateway.ts

  async handleConnection(client: AuthenticatedSocket) {
    try {
      let token: string | null = null;

      // 1. Try Auth Payload (Most reliable for both Admin/Customer)
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      token = client.handshake.auth?.token;

      // 2. Fallback to Cookies
      if (!token) {
        const rawCookies = client.handshake.headers.cookie;
        const isAdminConnection = client.handshake.query?.isAdmin === "true";
        if (rawCookies) {
          token = this.extractCookieByName(
            rawCookies,
            isAdminConnection ? "admin_token" : "auth_token",
          );
        }
      }

      // 3. Fallback to Header
      if (!token && client.handshake.headers.authorization) {
        const authHeader = client.handshake.headers.authorization;
        token = authHeader.startsWith("Bearer ")
          ? authHeader.substring(7)
          : authHeader;
      }

      if (!token) {
        this.logger.warn(
          `Connection rejected: No token found for socket ${client.id}`,
        );
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: process.env.JWT_ACCESS_SECRET,
      });

      client.data.user = {
        id: payload.sub,
        role: payload.role.toUpperCase(),
        email: payload.email,
      };

      // Join Admin room
      if (
        client.data.user.role === "ADMIN" ||
        client.handshake.query?.isAdmin === "true"
      ) {
        await client.join("admin-global-channel");
        this.logger.log(`Admin joined global stream: ${client.id}`);
      }

      this.logger.log(
        `Socket synchronized: ${client.id} | Role: ${client.data.user.role}`,
      );
    } catch {
      this.logger.error(`JWT Verification failed: ${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: AuthenticatedSocket) {
    this.logger.log(`Socket disconnected: ${client.id}`);
  }

  @SubscribeMessage("joinRoom")
  async handleJoinRoom(
    @MessageBody() dto: JoinRoomDto,
    @ConnectedSocket() client: AuthenticatedSocket,
  ) {
    const userId = client.data.user?.id;
    const userRole = client.data.user?.role;

    if (!userId) throw new WsException("Authentication required");

    const canAccess = await this.chatService.validateParticipant(
      dto.conversationId,
      userId,
      userRole,
    );

    if (!canAccess) throw new WsException("Unauthorized access to room");

    await client.join(dto.conversationId);
    return { success: true, roomId: dto.conversationId };
  }

  @SubscribeMessage("leaveRoom")
  async handleLeaveRoom(
    @MessageBody() dto: JoinRoomDto,
    @ConnectedSocket() client: AuthenticatedSocket,
  ) {
    await client.leave(dto.conversationId);
    return { success: true, roomId: dto.conversationId };
  }

  @SubscribeMessage("sendMessage")
  async handleMessage(
    @MessageBody() dto: SendMessageDto,
    @ConnectedSocket() client: AuthenticatedSocket,
  ) {
    try {
      const senderId = client.data.user?.id;
      const senderRole = client.data.user?.role;

      if (!senderId) throw new WsException("User session not found");

      const savedMessage = await this.chatService.saveMessage(
        dto,
        senderId,
        senderRole,
      );

      this.server.to(dto.conversationId).emit("newMessage", savedMessage);

      // Emit to Admin Global Channel (Admin will hear this)
      const role = client.data.user?.role?.toUpperCase();
      if (role !== "ADMIN") {
        // If a customer sends it, send to the admin global channel
        this.server.to("admin-global-channel").emit("newMessage", savedMessage);
      } else {
        // If an admin sends it, send to global channel but skip the sender
        client.to("admin-global-channel").emit("newMessage", savedMessage);
      }

      return { success: true, messageId: savedMessage.id };
    } catch (error: unknown) {
      throw new WsException(
        error instanceof Error ? error.message : "Failed to send message",
      );
    }
  }

  @SubscribeMessage("typing")
  handleTyping(
    @MessageBody() data: { conversationId: string },
    @ConnectedSocket() client: AuthenticatedSocket,
  ) {
    client.to(data.conversationId).emit("userTyping", {
      userId: client.data.user?.id,
    });
  }

  @SubscribeMessage("stopTyping")
  handleStopTyping(
    @MessageBody() data: { conversationId: string },
    @ConnectedSocket() client: AuthenticatedSocket,
  ) {
    client.to(data.conversationId).emit("userStoppedTyping", {
      userId: client.data.user?.id,
    });
  }

  private extractCookieByName(
    cookieString: string,
    name: string,
  ): string | null {
    const match = cookieString.match(new RegExp("(^| )" + name + "=([^;]+)"));
    return match ? decodeURIComponent(match[2]) : null;
  }
}
