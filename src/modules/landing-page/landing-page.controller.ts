import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  UseGuards,
  Patch,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import sharp from "sharp";
import { join } from "path";
import { promises as fs } from "fs";
import { LandingPageService } from "./landing-page.service";
import { CreateLandingPageDto } from "./dto/landing-page.dto";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";

@Controller("landing-pages")
export class LandingPageController {
  constructor(private readonly service: LandingPageService) {}

  @Post("save")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async save(@Body() dto: CreateLandingPageDto) {
    return this.service.saveLandingPage(dto);
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async update(
    @Param("id") id: string,
    @Body() dto: Partial<CreateLandingPageDto>,
  ) {
    return this.service.updateLandingPage(id, dto);
  }

  @Get("view/:slug")
  async view(@Param("slug") slug: string) {
    return this.service.getPageData(slug);
  }

  @Get("product/:productId")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async getByProduct(@Param("productId") productId: string) {
    return this.service.getByProductId(productId);
  }

  @Post("upload")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(
    FileInterceptor("image", {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB Limit
    }),
  )
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("No image file uploaded");
    }

    try {
      // Saves directly inside public/uploads/landing-pages
      const uploadDir = join(
        process.cwd(),
        "public",
        "uploads",
        "landing-pages",
      );
      await fs.mkdir(uploadDir, { recursive: true });

      const fileName = `lp-${Date.now()}.webp`;
      const filePath = join(uploadDir, fileName);

      await sharp(file.buffer).webp({ quality: 80 }).toFile(filePath);

      // Return path relative to your serveRoot ('/uploads')
      return {
        success: true,
        data: { image_url: `uploads/landing-pages/${fileName}` },
      };
    } catch (error) {
      console.error("Sharp Upload Error:", error);
      throw new BadRequestException("Failed to process uploaded image");
    }
  }
}
