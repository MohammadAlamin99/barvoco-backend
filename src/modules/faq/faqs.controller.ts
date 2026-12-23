import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
} from "@nestjs/common";
import { FaqsService } from "./faqs.service";
import { CreateFaqDto, UpdateFaqDto } from "./dto/faq.dto";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("faqs")
export class FaqsController {
  constructor(private readonly faqsService: FaqsService) {}

  // PUBLIC: Get list for Home Page
  @Get()
  findAll() {
    return this.faqsService.findAllPublic();
  }

  // ADMIN: Management Routes
  @Post()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  create(@Body() dto: CreateFaqDto) {
    return this.faqsService.create(dto);
  }

  @Get("admin/all")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  findAllAdmin() {
    return this.faqsService.findAllAdmin();
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(@Param("id") id: string, @Body() dto: UpdateFaqDto) {
    return this.faqsService.update(id, dto);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  remove(@Param("id") id: string) {
    return this.faqsService.remove(id);
  }
}
