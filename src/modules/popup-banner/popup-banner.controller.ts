import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { PopupBannerService } from "./popup-banner.service";
import { CreatePopupBannerDto } from "./dto/create-popup-banner.dto";
import { UpdatePopupBannerDto } from "./dto/update-popup-banner.dto";
import { FileInterceptor } from "@nestjs/platform-express";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { Request } from "express";

interface AuthenticatedRequest extends Request {
  user: any;
  uploadedFileUrl?: string;
}

@Controller("popup-banner")
export class PopupBannerController {
  constructor(private readonly popupBannerService: PopupBannerService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_update")
  create(@Body() createPopupBannerDto: CreatePopupBannerDto) {
    return this.popupBannerService.create(createPopupBannerDto);
  }

  @Post("upload-image")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_update") // Adjust permission as necessary
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "banners/popup",
      prefix: "popup-banner",
      width: 1000,
      height: 1000,
    }),
  )
  uploadImage(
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

  @Get()
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_view")
  findAll() {
    return this.popupBannerService.findAll();
  }

  // Public endpoint for storefront
  @Get("active")
  getActiveBanner() {
    return this.popupBannerService.getActiveBanner();
  }

  @Get(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_view")
  findOne(@Param("id") id: string) {
    return this.popupBannerService.findOne(id);
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_update")
  update(
    @Param("id") id: string,
    @Body() updatePopupBannerDto: UpdatePopupBannerDto,
  ) {
    return this.popupBannerService.update(id, updatePopupBannerDto);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("settings_update")
  remove(@Param("id") id: string) {
    return this.popupBannerService.remove(id);
  }
}
