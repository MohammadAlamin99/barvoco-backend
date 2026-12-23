// src/modules/notifications/notification.controller.ts
import { Controller, Get, Post, Param, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { NotificationService } from "./notification.service";

@Controller("notifications")
@UseGuards(AuthGuard("jwt"))
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  async getRecent() {
    return await this.notificationService.getRecent();
  }

  @Post("read-all")
  async markAllAsRead() {
    return await this.notificationService.markAllAsRead();
  }

  @Post(":id/read")
  async markAsRead(@Param("id") id: string) {
    return await this.notificationService.markAsRead(id);
  }
}
