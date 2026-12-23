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
import { SuppliersService } from "./suppliers.service";
import { CreateSupplierDto } from "./dto/create-supplier.dto";
import { UpdateSupplierDto } from "./dto/update-supplier.dto";
import { SupplierQueryDto } from "./dto/supplier-query.dto";
import { Request } from "express";

// ✅ কম্বো ফাইল থেকে বাল্ক ডিটিও দুটি একসাথে ইম্পোর্ট করা হলো
import {
  UpdateSupplierPositionsDto,
  BulkDeleteSupplierDto,
} from "./dto/bulk-supplier.dto";

import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

interface AuthenticatedRequest extends Request {
  uploadedFileUrl?: string;
}

@Controller("suppliers")
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  /**
   *  Supplier Image/Logo Upload (Admin Only)
   */
  @Post("upload-image")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "suppliers",
      prefix: "supplier",
      width: 400,
      height: 400,
    }),
  )
  uploadSupplierImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("Please upload an image file!");
    }
    return {
      success: true,
      image_url: req.uploadedFileUrl ?? "",
    };
  }

  /**
   *  Create Supplier (Admin Only)
   */
  @Post()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  create(@Body() dto: CreateSupplierDto) {
    return this.suppliersService.create(dto);
  }

  /**
   *  Get All Suppliers with Search, Filter & Pagination (Public/Admin List View)
   */
  @Get()
  findAll(@Query() query: SupplierQueryDto) {
    return this.suppliersService.findAll(query);
  }

  /**
   *  Bulk Update Priority/Positions (Admin Only)
   */
  @Patch("update-positions")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  updatePositions(@Body() dto: UpdateSupplierPositionsDto) {
    return this.suppliersService.updatePositions(dto);
  }

  /**
   *  Bulk Delete Suppliers (Admin Only)
   */
  @Delete("bulk-delete")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  bulkDelete(@Body() dto: BulkDeleteSupplierDto) {
    return this.suppliersService.bulkDelete(dto);
  }

  /**
   *  Get Single Supplier by ID or Slug
   */
  @Get(":idOrSlug")
  findOne(
    @Param("idOrSlug") idOrSlug: string,
    @Query("page") page: string,
    @Query("limit") limit: string,
  ) {
    return this.suppliersService.findOne(
      idOrSlug,
      Number(page) || 1,
      Number(limit) || 10,
    );
  }
  /**
   *  Update Single Supplier (Admin Only)
   */
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  update(@Param("id") id: string, @Body() dto: UpdateSupplierDto) {
    return this.suppliersService.update(id, dto);
  }

  /**
   *  Single Delete Supplier (Admin Only)
   */
  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("category_view")
  remove(@Param("id") id: string) {
    return this.suppliersService.remove(id);
  }
}
