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
import { SearchPlaceholderService } from "./search-placeholder.service";
import { CreateSearchPlaceholderDto } from "./dto/create-search-placeholder.dto";
import { UpdateSearchPlaceholderDto } from "./dto/update-search-placeholder.dto";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("search-placeholder")
export class SearchPlaceholderController {
  constructor(private readonly service: SearchPlaceholderService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_update")
  create(@Body() dto: CreateSearchPlaceholderDto) {
    return this.service.create(dto);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_view")
  findAll() {
    return this.service.findAll();
  }

  // পাবলিক এন্ডপয়েন্ট (নো অথেন্টিকেশন)
  @Get("active")
  getActive() {
    return this.service.getActive();
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_update")
  update(@Param("id") id: string, @Body() dto: UpdateSearchPlaceholderDto) {
    return this.service.update(Number(id), dto);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_update")
  remove(@Param("id") id: string) {
    return this.service.remove(Number(id));
  }
}
