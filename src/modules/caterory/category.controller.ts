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
import { CategoriesService } from "./category.service";
import { CreateCategoryDto } from "./dto/create-category.dto";
import { UpdateCategoryDto } from "./dto/update-category.dto";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Request } from "express";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { CategoryQueryDto } from "./dto/category-query.dto";
import { UpdateCategoryPositionsDto } from "./dto/update-category-positions.dto";
import { BulkDeleteCategoryDto } from "./dto/bulk-delete-category.dto";
import {
  AddCategoryProductsDto,
  UpdateCategoryProductPositionsDto,
} from "./dto/category-products.dto";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

interface AuthenticatedRequest extends Request {
  uploadedFileUrl?: string;
}

@Controller("categories")
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  /**
   *  Category Icon/Image Upload (Admin Only)
   */
  @Post("upload-image")
  // @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "categories",
      prefix: "cat",
      width: 800,
      height: 800,
      quality: 90,
    }),
  )
  uploadCategoryImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("Please upload an image file!");
    }
    return {
      success: true,
      image_url: req.uploadedFileUrl,
    };
  }

  /**
   *  Category Background/Banner Image Upload (Admin Only)
   */
  @Post("upload-background")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  @UseInterceptors(
    FileInterceptor("background"),
    ImageUploadInterceptor({
      folder: "categories/banners",
      prefix: "cat-bg",
      width: 1920,
      height: 600,
      quality: 90,
    }),
  )
  uploadCategoryBackground(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("Please upload a background banner file!");
    }
    return {
      success: true,
      background_image_url: req.uploadedFileUrl,
    };
  }

  /**
   *  Create Category (Admin Only)
   */
  @Post()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  create(@Body() dto: CreateCategoryDto) {
    return this.categoriesService.create(dto);
  }

  /**
   *  Get Full Nested Category Tree (Public)
   */
  @Get("tree")
  findAllTree(@Query("page") page: string, @Query("limit") limit: string) {
    return this.categoriesService.findAllTree(
      Number(page) || 1,
      Number(limit) || 10,
    );
  }

  /**
   * Get Flat List Categories with Search & Pagination
   */
  @Get()
  findAll(@Query() query: CategoryQueryDto) {
    return this.categoriesService.findAll(query);
  }

  /**
   *  Bulk Update Positions
   */
  @Patch("update-positions")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  updatePositions(@Body() dto: UpdateCategoryPositionsDto) {
    return this.categoriesService.updatePositions(dto);
  }

  /**
   *  Bulk Delete Categories
   */
  @Delete("bulk-delete")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  bulkDelete(@Body() dto: BulkDeleteCategoryDto) {
    return this.categoriesService.bulkDelete(dto);
  }

  /**
   * View Category Products with pagination, search, and show all options (Admin & Public)
   */
  @Get(":id/products")
  getCategoryProducts(
    @Param("id") id: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("search") search?: string,
    @Query("all") all?: string,
  ) {
    return this.categoriesService.getCategoryProducts(id, {
      page: Number(page) || 1,
      limit: Number(limit) || 20,
      search: search || "",
      all: all === "true" || all === "1",
    });
  }

  /**
   * Reorder Category's products (Drag & Drop)
   */
  @Patch(":id/products/reorder")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  updateProductPositions(
    @Param("id") id: string,
    @Body() dto: UpdateCategoryProductPositionsDto,
  ) {
    return this.categoriesService.updateProductPositions(id, dto);
  }

  /**
   * Add products to Category
   */
  @Post(":id/products")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  addProductsToCategory(
    @Param("id") id: string,
    @Body() dto: AddCategoryProductsDto,
  ) {
    return this.categoriesService.addProductsToCategory(id, dto.product_ids);
  }

  /**
   * Remove single product from Category
   */
  @Delete(":id/products/:productId")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  removeProductFromCategory(
    @Param("id") id: string,
    @Param("productId") productId: string,
  ) {
    return this.categoriesService.removeProductFromCategory(id, productId);
  }

  /**
   *  Get Single Category by ID (Public)
   */
  @Get(":id")
  async findOne(
    @Param("id") id: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    if (!id) throw new BadRequestException("ID is required");

    return this.categoriesService.findOne(
      id,
      Number(page) || 1,
      Number(limit) || 10,
    );
  }

  /**
   *  Update Single Category
   */
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  update(@Param("id") id: string, @Body() dto: UpdateCategoryDto) {
    return this.categoriesService.update(id, dto);
  }

  /**
   *  Single Delete Category
   */
  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  remove(@Param("id") id: string) {
    return this.categoriesService.remove(id);
  }
}
