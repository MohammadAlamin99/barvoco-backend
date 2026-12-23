import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { FileInterceptor } from "@nestjs/platform-express";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { OptionalJwtAuthGuard } from "../cart/optional-auth.guard";
import { ProductRequestService } from "./product-request.service";
import { CreateProductRequestDto } from "./dto/create-product-request.dto";
import { UpdateProductRequestDto } from "./dto/update-product-request.dto";
import { QueryProductRequestDto } from "./dto/query-product-request.dto";
import { Request } from "express";

interface AuthenticatedRequest extends Request {
  user?: { id: string };
  uploadedFileUrl?: string;
}

@Controller("product-request")
export class ProductRequestController {
  constructor(private readonly service: ProductRequestService) {}

  /**
   * Public: Submit a product request (supports multipart or json)
   */
  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "product-requests",
      prefix: "req",
      width: 1200,
      height: 1200,
      quality: 90,
    }),
  )
  async create(
    @Body() dto: CreateProductRequestDto,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    const userId = req.user?.id;
    const uploadedUrl = req.uploadedFileUrl;
    const data = await this.service.create(dto, userId, uploadedUrl);
    return {
      success: true,
      message: "Product request submitted successfully",
      data,
    };
  }

  /**
   * Public: Standalone image upload for product request
   */
  @Post("upload-image")
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "product-requests",
      prefix: "req",
      width: 1200,
      height: 1200,
      quality: 90,
    }),
  )
  uploadImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("Please select an image file to upload");
    }
    return {
      success: true,
      image_url: req.uploadedFileUrl,
    };
  }

  /**
   * Admin: List all product requests with pagination and filters
   */
  @Get("admin")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async findAllAdmin(@Query() query: QueryProductRequestDto) {
    return await this.service.findAllAdmin(query);
  }

  /**
   * Admin: View specific product request
   */
  @Get("admin/:id")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async findOne(@Param("id") id: string) {
    return await this.service.findOne(id);
  }

  /**
   * Admin: Update product request status and/or admin note
   */
  @Patch("admin/:id")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async update(
    @Param("id") id: string,
    @Body() dto: UpdateProductRequestDto,
  ) {
    return await this.service.update(id, dto);
  }

  /**
   * Admin: Delete product request
   */
  @Delete("admin/:id")
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async remove(@Param("id") id: string) {
    return await this.service.remove(id);
  }
}
