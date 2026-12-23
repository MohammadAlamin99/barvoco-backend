import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Delete,
  Query,
  UseGuards,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { IncompleteOrdersWriteService } from "./services/incomplete-orders-write.service";
import { IncompleteOrdersReadService } from "./services/incomplete-orders-read.service";
import {
  CaptureIncompleteDto,
  BulkDeleteDto,
} from "./dto/capture-incomplete.dto";
import { ConfirmIncompleteOrderDto } from "./dto/confirm-incomplete.dto";
import { RolesGuard } from "src/common/guards/roles.guard";
import { AuthGuard } from "@nestjs/passport";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { Request } from "express";

interface RequestWithUser extends Request {
  user?: {
    id: string;
    role?: string;
  };
}

@Controller("incomplete-orders")
export class IncompleteOrdersController {
  constructor(
    private readonly writeService: IncompleteOrdersWriteService,
    private readonly readService: IncompleteOrdersReadService,
  ) {}

  // Tracks customer data (Public or Auth)
  @Post("track")
  async track(@Body() dto: CaptureIncompleteDto, @Req() req: RequestWithUser) {
    // Safely access user id without 'any'
    const userId = req.user?.id || null;
    return await this.writeService.trackIncomplete(userId, dto);
  }

  // Admin view list
  @Get()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async findAll(@Query() query: Record<string, unknown>) {
    return await this.readService.findAll(query);
  }

  @Post(":id/confirm")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async confirm(
    @Param("id") id: string,
    @Body() dto: ConfirmIncompleteOrderDto,
    @Req() req: RequestWithUser,
  ) {
    if (!req.user?.id) {
      throw new UnauthorizedException();
    }

    return this.writeService.confirmIncomplete(id, dto, req.user.id);
  }

  // Admin manual single delete
  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async remove(@Param("id") id: string) {
    return await this.writeService.deleteIncomplete(id);
  }

  // 🛠️ Admin bulk delete
  @Post("bulk-delete")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async bulkRemove(@Body() dto: BulkDeleteDto) {
    return await this.writeService.bulkDeleteIncomplete(dto.ids);
  }
}
