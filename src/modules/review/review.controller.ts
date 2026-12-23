import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  Patch,
  Param,
  Get,
  Delete,
  Query,
  UseInterceptors,
  UploadedFiles,
  BadRequestException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { ReviewStatus } from "@prisma/client";
import { CreateReviewDto } from "./dto/create-review.dto";
import { ReviewsWriteService } from "./services/reviews-write.service";
import { ReviewsReadService } from "./services/reviews-read.service";
import { ReviewQuery } from "src/@types/review-query.type";
import { FilesInterceptor } from "@nestjs/platform-express";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { Request } from "express";
import { UpdateReviewDto } from "./dto/update-review.dto";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { OptionalJwtAuthGuard } from "../cart/optional-auth.guard";

interface AuthenticatedRequest extends Request {
  user: { id: string };
  uploadedFileUrls?: string[];
}

@Controller("reviews")
export class ReviewsController {
  constructor(
    private readonly reviewsWriteService: ReviewsWriteService,
    private readonly reviewsReadService: ReviewsReadService,
  ) {}

  @Get("admin/metrics-summary")
  @Roles("ADMIN")
  @CheckPermissions("review_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async getMetrics() {
    return await this.reviewsReadService.getMetricsSummary();
  }
  @Post("admin/:id/upload-images")
  @Roles("ADMIN")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(
    FilesInterceptor("images", 5),
    ImageUploadInterceptor({
      folder: "reviews",
      prefix: "rev",
      width: 800,
      height: 800,
    }),
  )
  async uploadAndLinkReviewImages(
    @Param("id") id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
  ) {
    if (!files || files.length === 0)
      throw new BadRequestException("Please upload at least one image file!");

    const newPaths = req.uploadedFileUrls || [];

    // Immediately link to database
    await this.reviewsWriteService.updateReviewImages(id, newPaths);

    return {
      success: true,
      image_urls: newPaths,
    };
  }

  // customer image upload
  @Post("upload-images")
  @UseGuards(OptionalJwtAuthGuard)
  @UseInterceptors(
    FilesInterceptor("images", 5),
    ImageUploadInterceptor({
      folder: "reviews",
      prefix: "rev",
      width: 800,
      height: 800,
    }),
  )
  customerUploadImages(
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
  ) {
    if (!files || files.length === 0)
      throw new BadRequestException("Please upload at least one image file!");
    return {
      success: true,
      data: req.uploadedFileUrls || [],
    };
  }
  // 🚀 FIXED: Set explicitly to string literal 'CUSTOMER' to prevent dependency compilation drops
  // @Post()
  // @UseGuards(AuthGuard("jwt"))
  // async create(@Body() dto: CreateReviewDto, @Req() req: AuthenticatedRequest) {
  //   const userId = req.user?.id;
  //   return this.reviewsWriteService.createReview(dto, userId);
  // }

  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  async create(@Body() dto: CreateReviewDto, @Req() req: AuthenticatedRequest) {
    const userId = req.user?.id;
    return this.reviewsWriteService.createReview(dto, userId);
  }
  @Get("product/:productId")
  async getByProduct(@Param("productId") productId: string) {
    return await this.reviewsReadService.getProductReviews(productId);
  }

  @Get("admin/all")
  @Roles("ADMIN")
  @CheckPermissions("review_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async findAll(@Query() query: ReviewQuery) {
    return await this.reviewsReadService.findAllForAdmin(query);
  }

  @Patch("admin/:id/status")
  @Roles("ADMIN")
  @CheckPermissions("review_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async updateStatus(
    @Param("id") id: string,
    @Body("status") status: ReviewStatus,
  ) {
    return await this.reviewsWriteService.updateStatus(id, status);
  }

  @Patch("admin/:id/update")
  @Roles("ADMIN")
  @CheckPermissions("review_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async updateReviewDetails(
    @Param("id") id: string,
    @Body() updateDto: UpdateReviewDto,
  ) {
    return await this.reviewsWriteService.updateReviewDetails(
      id,
      updateDto.rating,
      updateDto.comment || "",
      updateDto.images || [],
      updateDto.createdAt,
    );
  }

  @Delete("admin/:id")
  @Roles("ADMIN")
  @CheckPermissions("review_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async remove(@Param("id") id: string) {
    return await this.reviewsWriteService.deleteReview(id);
  }
}
