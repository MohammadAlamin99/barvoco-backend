import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Patch,
  Delete,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { BrandsService } from "./brands.service";
import { CreateBrandDto } from "./dto/create-brand.dto";
import { UpdateBrandDto } from "./dto/update-brand.dto";
import { BrandQueryDto } from "./dto/brand-query.dto";
import { BulkDeleteBrandDto } from "./dto/bulk-delete-brand.dto";
import { UpdateBrandPositionsDto } from "./dto/update-brand-positions.dto";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";

import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("brand")
export class BrandsController {
  constructor(private readonly brandsService: BrandsService) {}

  /**
   * 🚀 1. Isolated Brand Image Upload (Admin Only)
   * Intercepts multipart/form-data image, optimizes via Sharp and saves locally.
   */
  @Post("upload-image")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "brands",
      prefix: "brand",
      width: 500,
      height: 500,
    }),
  )
  uploadBrandImage(@UploadedFile() file: Express.Multer.File, @Req() req: any) {
    if (!file) {
      throw new BadRequestException("Please upload an image file!");
    }

    return {
      success: true,
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
      logo_url: req.uploadedFileUrl,
    };
  }

  /**
   * 🚀 2. Create Brand (Admin Only)
   * Receives structural JSON containing the optimized asset url path.
   */
  @Post()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  create(@Body() dto: CreateBrandDto) {
    return this.brandsService.create(dto);
  }

  /**
   * 🚀 3. Get All Brands (Public)
   * High performance data streaming with pagination, full text search, and Redis caching.
   */
  @Get()
  findAll(@Query() query: BrandQueryDto) {
    return this.brandsService.findAll(query);
  }

  // get all active brands for store front
  @Get("active")
  findAllActive(@Query() query: BrandQueryDto) {
    return this.brandsService.findAllActive(query);
  }

  /**
   * 🚀 4. Bulk Update Positions (Admin Only)
   * Handles multi-row sequential database synchronization for drag-and-drop ordering.
   */
  @Patch("update-positions")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  updatePositions(@Body() dto: UpdateBrandPositionsDto) {
    return this.brandsService.updatePositions(dto);
  }

  /**
   * 🚀 5. Bulk Delete Brands (Admin Only)
   * Triggers simultaneous bulk record eviction via transaction matrix.
   */
  @Delete("bulk-delete")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  bulkDelete(@Body() dto: BulkDeleteBrandDto) {
    return this.brandsService.bulkDelete(dto);
  }

  /**
   * 🚀 6. Get Single Brand by ID (Public)
   */
  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.brandsService.findOne(id);
  }

  /**
   * 🚀 7. Update Single Brand (Admin Only)
   */
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  update(@Param("id") id: string, @Body() dto: UpdateBrandDto) {
    return this.brandsService.update(id, dto);
  }

  /**
   * 🚀 8. Single Delete Brand (Admin Only)
   */
  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  remove(@Param("id") id: string) {
    return this.brandsService.remove(id);
  }
}
