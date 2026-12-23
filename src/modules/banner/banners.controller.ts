import {
  Body,
  Controller,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
  BadRequestException,
  Patch,
  Param,
  Get,
  Delete,
  UploadedFiles,
} from "@nestjs/common";
import { BannersService } from "./banners.service";
import { RolesGuard } from "src/common/guards/roles.guard";
import { AuthGuard } from "@nestjs/passport";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { FilesInterceptor } from "@nestjs/platform-express";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { CreateBannerDto } from "./dto/create-banner.dto";
import { UpdateBannerDto } from "./dto/update-banner.dto";

@Controller("banners")
export class BannersController {
  constructor(private readonly bannersService: BannersService) {}

  /**
   * Image upload
   */
  @Post("upload-bulk")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("content_view")
  @UseInterceptors(
    FilesInterceptor("banners", 8),
    ImageUploadInterceptor({
      folder: "banners",
      prefix: "promo",
      width: 1920,
      height: 720,
    }),
  )
  uploadBulkBanners(
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: any,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException("At least one image is required");
    }
    return {
      success: true,
      image_urls: (req as { uploadedFileUrls: string[] }).uploadedFileUrls,
    };
  }
  /**
   * Banner Save API (For Save button)
   */
  @Post()
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("content_view")
  async createBanner(@Body() dto: CreateBannerDto) {
    return await this.bannersService.create(dto);
  }

  /**
   *  Banner Update API (For Edit mode)
   */
  @Patch(":id")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("content_view")
  async updateBanner(@Param("id") id: string, @Body() dto: UpdateBannerDto) {
    return await this.bannersService.update(id, dto);
  }

  /**
   *  List API (For Admin Panel)
   */
  @Get("admin-list")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("content_view")
  async findAll() {
    return await this.bannersService.findAllAdmin();
  }

  /**
   *  Public API (For Website)
   */
  @Get("public")
  async getPublic() {
    return await this.bannersService.getPublicBanners();
  }

  /**
   *  Delete Banner API
   */
  @Delete(":id")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("content_view")
  async remove(@Param("id") id: string) {
    return await this.bannersService.remove(id);
  }
}
