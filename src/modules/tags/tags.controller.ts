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

import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { TagsService } from "./tags.service";
import { CreateTagDto } from "./dto/create-tag.dto";
import { UpdateTagDto } from "./dto/update-tag.dto";
import { TagQueryDto } from "./dto/tag-query.dto";
import {
  UpdateTagPositionsDto,
  BulkDeleteTagDto,
  UpdateTagProductPositionsDto,
  AddTagProductsDto,
} from "./dto/bulk-tag.dto";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { FileInterceptor } from "@nestjs/platform-express";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { AuthenticatedRequest } from "../products/products.controller";

@Controller("tags")
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  // upload tag image
  @Post("upload-image")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "tags/images",
      prefix: "tag-image",
      width: 400,
      height: 400,
    }),
  )
  uploadTagImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("Please upload a banner file!");
    }
    return {
      success: true,
      image_url: req.uploadedFileUrl,
    };
  }

  // upload tag banner
  @Post("upload-banner")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  @UseInterceptors(
    FileInterceptor("banner"),
    ImageUploadInterceptor({
      folder: "tags/banners",
      prefix: "tag-banner",
      width: 1920,
      height: 200,
    }),
  )
  uploadTagBanner(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("Please upload a banner file!");
    }
    return {
      success: true,
      banner_url: req.uploadedFileUrl,
    };
  }

  /**
   * 1. Get dynamic Home Page sections (Flash Sales, Best Sellers, etc.)
   * This is a static route, MUST stay above ':idOrSlug'
   */
  @Get("home")
  getHomePage() {
    return this.tagsService.getHomePage();
  }

  /**
   * 2. Create Tag (Admin Only)
   */
  @Post()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  create(@Body() dto: CreateTagDto) {
    return this.tagsService.create(dto);
  }

  /**
   * 3. Get All Tags with Search & Filter (Admin List View)
   */
  @Get()
  findAll(@Query() query: TagQueryDto) {
    return this.tagsService.findAll(query);
  }

  /**
   * 4. Bulk Update Priority Positions (Admin Only - for drag & drop)
   */
  @Patch("update-positions")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  updatePositions(@Body() dto: UpdateTagPositionsDto) {
    return this.tagsService.updatePositions(dto);
  }

  /**
   * 5. Bulk Delete Tags (Admin Only)
   */
  @Delete("bulk-delete")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  bulkDelete(@Body() dto: BulkDeleteTagDto) {
    return this.tagsService.bulkDelete(dto);
  }

  /**
   * 6. View Tag Products with pagination, search, and show all options (Admin & Public)
   */
  @Get(":id/products")
  getTagProducts(
    @Param("id") id: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("search") search?: string,
    @Query("all") all?: string,
  ) {
    return this.tagsService.getTagProducts(id, {
      page: Number(page) || 1,
      limit: Number(limit) || 20,
      search: search || "",
      all: all === "true" || all === "1",
    });
  }

  /**
   * 7. Reorder Tag's products (Drag & Drop)
   */
  @Patch(":id/products/reorder")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  updateProductPositions(
    @Param("id") id: string,
    @Body() dto: UpdateTagProductPositionsDto,
  ) {
    return this.tagsService.updateProductPositions(id, dto);
  }

  /**
   * 8. Add products to Tag
   */
  @Post(":id/products")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  addProductsToTag(@Param("id") id: string, @Body() dto: AddTagProductsDto) {
    return this.tagsService.addProductsToTag(id, dto.product_ids);
  }

  /**
   * 9. Remove single product from Tag
   */
  @Delete(":id/products/:productId")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  removeProductFromTag(
    @Param("id") id: string,
    @Param("productId") productId: string,
  ) {
    return this.tagsService.removeProductFromTag(id, productId);
  }

  /**
   * 10. View Single Tag & its paginated products (Public / Category View)
   */
  @Get(":idOrSlug")
  findOne(
    @Param("idOrSlug") idOrSlug: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.tagsService.findOne(
      idOrSlug,
      Number(page) || 1,
      Number(limit) || 10,
    );
  }

  /**
   * 11. Update Single Tag (Admin Only)
   */
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(@Param("id") id: string, @Body() dto: UpdateTagDto) {
    return this.tagsService.update(id, dto);
  }

  /**
   * 12. Single Delete Tag (Admin Only)
   */
  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  remove(@Param("id") id: string) {
    return this.tagsService.remove(id);
  }
}
