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
import { AuthGuard } from "@nestjs/passport";
import { UserRole } from "@prisma/client";
import { Roles } from "src/common/decorators/roles.decorator";
import { RolesGuard } from "src/common/guards/roles.guard";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { BlogsService } from "./services/blogs.service";
import { CreateBlogDto } from "./dto/create-blog.dto";
import { UpdateBlogDto } from "./dto/update-blog.dto";
import { BlogQueryDto } from "./dto/blog-query.dto";

interface AuthenticatedRequest extends Request {
  user: { id: string; role: UserRole };
  uploadedFileUrl?: string;
}

@Controller("blogs")
export class BlogsController {
  constructor(private readonly blogsService: BlogsService) {}

  @Post("upload-image")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "blogs",
      prefix: "blog",
      width: 855,
      height: 1386,
    }),
  )
  uploadBlogImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException("Please upload an image file");
    return { success: true, image_url: req.uploadedFileUrl };
  }

  // get main blog banner
  @Get("main-banner")
  getMainBanner() {
    return this.blogsService.getMainBanner();
  }
  // upload main blog banner
  @Post("upload-banner")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "blogs/banner",
      prefix: "banner",
      width: 1920,
      height: 600,
    }),
  )
  async uploadBlogBanner(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException("Please upload an image file");
    if (req.uploadedFileUrl) {
      await this.blogsService.updateMainBanner(req.uploadedFileUrl);
    }

    return {
      success: true,
      image_url: req.uploadedFileUrl,
      message: "Main banner updated successfully",
    };
  }

  //create blog
  @Post()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateBlogDto) {
    return this.blogsService.create(req.user.id, dto);
  }

  //find all blogs
  @Get()
  findAll(@Query() query: BlogQueryDto) {
    return this.blogsService.findAll(query, false);
  }

  //find all blogs for admin
  @Get("admin-list")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  findAllAdmin(@Query() query: BlogQueryDto) {
    return this.blogsService.findAll(query, true);
  }

  //find blog by slug
  @Get("post/:slug")
  findBySlug(@Param("slug") slug: string) {
    return this.blogsService.findBySlug(slug);
  }

  //find blog by id
  @Get(":id")
  findById(@Param("id") id: string) {
    return this.blogsService.findById(id);
  }

  //update blog
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(@Param("id") id: string, @Body() dto: UpdateBlogDto) {
    return this.blogsService.update(id, dto);
  }

  //bulk delete blog
  @Delete("bulk-delete")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  bulkDelete(@Body("ids") ids: string[]) {
    return this.blogsService.bulkDelete(ids);
  }

  //delete blog
  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  remove(@Param("id") id: string) {
    return this.blogsService.remove(id);
  }
}
