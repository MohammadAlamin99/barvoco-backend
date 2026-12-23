import {
  Controller,
  Get,
  Patch,
  Post,
  Body,
  UseInterceptors,
  UploadedFile,
  UseGuards,
  BadRequestException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { FileInterceptor } from "@nestjs/platform-express";
import { UserRole } from "@prisma/client";
import sharp from "sharp";
import { join } from "path";

import { SettingsService } from "./settings.service";
import { UpdateSettingsDto } from "./dto/update-settings.dto";
import { Roles } from "src/common/decorators/roles.decorator";
import { RolesGuard } from "src/common/guards/roles.guard";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("settings")
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  async getSettings() {
    return await this.settingsService.getSettings();
  }

  @Patch()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_view")
  async updateSettings(@Body() dto: UpdateSettingsDto) {
    return await this.settingsService.updateSettings(dto);
  }

  @Post("upload-logo")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_view")
  @UseInterceptors(FileInterceptor("image")) // Interceptor only handles the file upload to memory
  async uploadLogo(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("Please upload an image file!");

    // 1. Generate a random name with .webp extension
    const randomName = Array(32)
      .fill(null)
      .map(() => Math.round(Math.random() * 16).toString(16))
      .join("");
    const filename = `${randomName}.webp`;
    const filePath = join(process.cwd(), "public/uploads/settings", filename);

    // 2. Use sharp to convert to webp and save to disk
    await sharp(file.buffer).webp({ quality: 80 }).toFile(filePath);

    // 3. Return the clean URL
    return {
      success: true,
      image_url: `/uploads/settings/${filename}`,
    };
  }
}
