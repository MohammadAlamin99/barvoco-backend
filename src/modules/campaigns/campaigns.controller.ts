// import {
//   Controller,
//   Get,
//   Post,
//   Body,
//   Patch,
//   Param,
//   Delete,
//   Query,
//   UseGuards,
//   UseInterceptors,
//   UploadedFile,
//   Req,
//   BadRequestException,
// } from "@nestjs/common";
// import { CampaignsService } from "./campaigns.service";
// import { CreateCampaignDto } from "./dto/create-campaign.dto";
// import { UpdateCampaignDto } from "./dto/update-campaign.dto";

// import { AuthGuard } from "@nestjs/passport";
// import { RolesGuard } from "src/common/guards/roles.guard";
// import { Roles } from "src/common/decorators/roles.decorator";
// import { UserRole } from "@prisma/client";
// import { CheckPermissions } from "src/common/decorators/permissions.decorator";
// import { CampaignQueryDto } from "./dto/campaign-query.dto";
// import { FileInterceptor } from "@nestjs/platform-express";
// import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
// import { AuthenticatedRequest } from "../products/products.controller";

// @Controller("campaigns")
// export class CampaignsController {
//   constructor(private readonly campaignsService: CampaignsService) {}

//   @Post("upload-bannner")
//   @Roles(UserRole.ADMIN)
//   @UseGuards(AuthGuard("jwt"), RolesGuard)
//   @CheckPermissions("campaign_view")
//   @UseInterceptors(
//     FileInterceptor("banner"),
//     ImageUploadInterceptor({
//       folder: "campaigns/banners",
//       prefix: "camp-bg",
//       width: 1200,
//       height: 400,
//     }),
//   )
//   uploadCategoryBackground(
//     @UploadedFile() file: Express.Multer.File,
//     @Req() req: AuthenticatedRequest,
//   ) {
//     if (!file) {
//       throw new BadRequestException("Please upload a background banner file!");
//     }
//     return {
//       success: true,
//       background_image_url: req.uploadedFileUrl,
//     };
//   }

//   @Post()
//   @Roles(UserRole.ADMIN)
//   @CheckPermissions("campaign_view")
//   @UseGuards(AuthGuard("jwt"), RolesGuard)
//   create(@Body() dto: CreateCampaignDto) {
//     return this.campaignsService.create(dto);
//   }

//   @Get()
//   findAll(@Query() query: CampaignQueryDto) {
//     return this.campaignsService.findAll(query);
//   }

//   @Get("active")
//   findAllActive() {
//     return this.campaignsService.findAllActive();
//   }

//   @Get(":idOrSlug")
//   findOne(@Param("idOrSlug") idOrSlug: string) {
//     return this.campaignsService.findOne(idOrSlug);
//   }

//   @Patch(":id")
//   @Roles(UserRole.ADMIN)
//   @CheckPermissions("campaign_view")
//   @UseGuards(AuthGuard("jwt"), RolesGuard)
//   update(@Param("id") id: string, @Body() dto: UpdateCampaignDto) {
//     return this.campaignsService.update(id, dto);
//   }

//   @Delete(":id")
//   @Roles(UserRole.ADMIN)
//   @CheckPermissions("campaign_view")
//   @UseGuards(AuthGuard("jwt"), RolesGuard)
//   remove(@Param("id") id: string) {
//     return this.campaignsService.remove(id);
//   }
// }

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { CampaignsService } from "./campaigns.service";
import { CreateCampaignDto } from "./dto/create-campaign.dto";
import { UpdateCampaignDto } from "./dto/update-campaign.dto";

import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { CampaignQueryDto } from "./dto/campaign-query.dto";
import { FileInterceptor } from "@nestjs/platform-express";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { AuthenticatedRequest } from "../products/products.controller";

@Controller("campaigns")
export class CampaignsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  // (URL Typo Fixed & Method Renamed)
  @Post("upload-banner")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("campaign_view") // এখানে চাইলে campaign_manage দিতে পারেন
  @UseInterceptors(
    FileInterceptor("banner"),
    ImageUploadInterceptor({
      folder: "campaigns/banners",
      prefix: "camp-bg",
      width: 1200,
      height: 400,
    }),
  )
  uploadCampaignBanner(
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

  // thumbline images
  @Post("upload-image")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @CheckPermissions("campaign_view")
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "campaigns/images",
      prefix: "camp-img",
      width: 600,
      height: 600,
    }),
  )
  uploadCampaignImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("Please upload a campaign image file!");
    }
    return {
      success: true,
      image_url: req.uploadedFileUrl, // এই URL টি আপনি Create/Update DTO-র 'image' ফিল্ডে পাঠাবেন
    };
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("campaign_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  create(@Body() dto: CreateCampaignDto) {
    return this.campaignsService.create(dto);
  }

  @Get()
  findAll(@Query() query: CampaignQueryDto) {
    return this.campaignsService.findAll(query);
  }

  @Get("active")
  findAllActive() {
    return this.campaignsService.findAllActive();
  }

  // এই রুটটি id অথবা slug দুইটাই রিসিভ করবে (Service এ decodeURIComponent হ্যান্ডেল করা আছে)
  @Get(":idOrSlug")
  findOne(
    @Param("idOrSlug") idOrSlug: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.campaignsService.findOne(idOrSlug, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("campaign_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(@Param("id") id: string, @Body() dto: UpdateCampaignDto) {
    return this.campaignsService.update(id, dto);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("campaign_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  remove(@Param("id") id: string) {
    return this.campaignsService.remove(id);
  }
}
