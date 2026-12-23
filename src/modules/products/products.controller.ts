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
  Req,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Res,
  UploadedFiles,
  Ip,
} from "@nestjs/common";
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express";
import { ProductsWriteService } from "./products-write.service";
import { ProductsReadService } from "./products-read.service";
import { ProductsBulkService } from "./products-bulk.service";
import { CreateProductDto } from "./dto/create-product.dto";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";
import { UpdateVariantDto } from "./dto/update-variant.dto";
import { ProductVariantService } from "./product-variant.service";
import { ProductTransferService } from "./product-transfer.service";
import { Response, Request } from "express";
import { SearchProductDto } from "./dto/search-product.dto";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { ProductFilterQuery } from "src/@types/product-filter-query.type";
import { FilterProductService } from "./filter-product.service";
import { BulkDeleteProductsDto } from "./dto/bulk-delete-products.dto";
import archiver from "archiver";
import * as path from "path";
import * as fs from "fs";
import axios from "axios";

export interface AuthenticatedRequest extends Request {
  user: {
    id: string;
  };
  uploadedFileUrl?: string;
  uploadedFileUrls?: string[];
}

@Controller("products")
export class ProductsController {
  constructor(
    private readonly writeService: ProductsWriteService,
    private readonly readService: ProductsReadService,
    private readonly bulkService: ProductsBulkService,
    private readonly variantService: ProductVariantService,
    private readonly transferService: ProductTransferService,
    private readonly filterProductService: FilterProductService,
  ) {}

  // Export Route
  @Get("export")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async export(@Res() res: Response) {
    const buffer = await this.transferService.exportProductsToExcel();
    res.set({
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="products_export.xlsx"',
    });

    return res.send(buffer);
  }

  // Import Route
  @Post("import")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(FileInterceptor("file"))
  async import(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("No file uploaded");
    return await this.transferService.importProductsFromExcel(file.buffer);
  }

  @Post("upload-variant-image")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(
    FileInterceptor("image"),
    ImageUploadInterceptor({
      folder: "variants",
      prefix: "variant",
      width: 800,
      height: 800,
    }),
  )
  // upload variant image
  uploadVariantImage(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file)
      throw new BadRequestException("Please upload a variant image file!");
    return {
      success: true,
      message: "Variant image uploaded successfully",
      image_url: req.uploadedFileUrl ?? "",
    };
  }

  @Post("upload-image")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(
    FilesInterceptor("images", 8),
    ImageUploadInterceptor({
      folder: "products",
      prefix: "product",
      width: 1600,
      height: 1600,
    }),
  )
  uploadProductImage(
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException("Please upload at least one image file!");
    }
    return {
      success: true,
      image_urls: req.uploadedFileUrls ?? [],
    };
  }

  @Post("upload-real-images")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  @UseInterceptors(
    FilesInterceptor("images", 100),
    ImageUploadInterceptor({
      folder: "real-images",
      prefix: "real",
      width: 2400,
      height: 2400,
    }),
  )
  uploadRealImages(
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException("Please upload at least one image file!");
    }
    return {
      success: true,
      image_urls: req.uploadedFileUrls ?? [],
    };
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  create(@Body() dto: CreateProductDto, @Req() req: AuthenticatedRequest) {
    return this.writeService.create(dto, req.user?.id);
  }

  @Get("search")
  search(@Query() dto: SearchProductDto) {
    return this.readService.search(dto);
  }

  // get recent view products
  @Get("recent")
  async getRecent(
    @Ip() ip: string,
    @Query("page") page: number = 1,
    @Query("limit") limit: number = 10,
  ) {
    return this.readService.getRecentlyViewed(ip, +page, +limit);
  }

  // get related products
  @Get(":id/related")
  async getRelated(@Param("id") id: string, @Query("limit") limit: number) {
    return this.readService.getRelatedProducts(id, limit);
  }

  // Download all real images as a zip archive (Admin only)
  @Get(":id/download-real-images")
  @Roles(UserRole.ADMIN)
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async downloadRealImages(@Param("id") id: string, @Res() res: Response) {
    const { product, realImages } =
      await this.readService.getRealImagesForDownload(id);
    if (!realImages || realImages.length === 0) {
      throw new BadRequestException("No real images found for this product!");
    }

    const sanitizedSlug = (product.slug || product.name || "product").replace(
      /[^a-zA-Z0-9_-]/g,
      "_",
    );
    const zipFileName = `${sanitizedSlug}-real-images.zip`;

    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${zipFileName}"`,
    );

    const archive =
      typeof (archiver as any) === "function"
        ? (archiver as any)("zip", { zlib: { level: 9 } })
        : new (archiver as any).ZipArchive({ zlib: { level: 9 } });
    archive.pipe(res);

    for (let i = 0; i < realImages.length; i++) {
      const imgUrl = realImages[i];
      if (typeof imgUrl !== "string" || !imgUrl.trim()) continue;

      const cleanPath = imgUrl.trim();
      const ext = path.extname(cleanPath) || ".webp";
      const entryName = `${sanitizedSlug}-real-${i + 1}${ext}`;

      // Local file path
      if (
        cleanPath.startsWith("/uploads/") ||
        cleanPath.startsWith("uploads/")
      ) {
        const relative = cleanPath.startsWith("/")
          ? cleanPath.slice(1)
          : cleanPath;
        const localFilePath = path.join(process.cwd(), "public", relative);
        if (fs.existsSync(localFilePath)) {
          archive.file(localFilePath, { name: entryName });
          continue;
        }
      }

      // External or fallback URL
      try {
        const fullUrl = cleanPath.startsWith("http")
          ? cleanPath
          : `http://localhost:${process.env.PORT || 8083}/${cleanPath.replace(/^\/+/, "")}`;
        const response = await axios.get(fullUrl, {
          responseType: "arraybuffer",
          timeout: 8000,
        });
        archive.append(Buffer.from(response.data), { name: entryName });
      } catch (err) {
        // Skip failed single image and proceed with others
      }
    }

    await archive.finalize();
  }
  // find all products
  @Get()
  findAll(@Query() query: any) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    return this.readService.findAll(query);
  }

  @Get("filter/options")
  getFilterOptions(@Query() query: ProductFilterQuery) {
    return this.filterProductService.getFilterOptions(query);
  }

  @Get("filter/brands")
  getBrandFilterOptions() {
    return this.filterProductService.getBrandFilterOptions();
  }

  @Get("filter/categories")
  getCategoryFilterOptions(@Query() query: ProductFilterQuery) {
    return this.filterProductService.getCategoryFilterOptions(query);
  }

  @Get("filter")
  filterProducts(@Query() query: ProductFilterQuery) {
    return this.filterProductService.findAll(query);
  }

  // 🚀 Get all selectable products for campaigns, promotions, etc.
  @Get("selectable-ids")
  getSelectableProductIds(@Query("status") status?: string) {
    return this.readService.getSelectableProductIds(status);
  }

  // get single product
  @Get(":idOrSlug")
  findOne(@Param("idOrSlug") idOrSlug: string, @Req() req: Request) {
    const ip =
      (req.headers["x-forwarded-for"] as string)?.split(",")[0] || req.ip || "";

    return this.readService.findOne(idOrSlug, ip);
  }
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(
    @Param("id") id: string,
    @Body() dto: Partial<CreateProductDto>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.writeService.update(id, dto, req.user.id);
  }

  @Delete("bulk-delete")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  bulkDelete(
    @Body() dto: BulkDeleteProductsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const uniqueIds = [...new Set(dto.ids)];
    return this.bulkService.bulkDelete(uniqueIds, req.user.id);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.bulkService.remove(id, req.user.id);
  }

  // update variant
  @Patch("variants/:variantId")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  updateVariant(
    @Param("variantId") variantId: string,
    @Body() dto: UpdateVariantDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.variantService.updateVariant(variantId, dto, req.user.id);
  }
  // delete variant
  @Delete("variants/:variantId")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("product_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  deleteVariant(
    @Param("variantId") variantId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.variantService.deleteVariant(variantId, req.user.id);
  }
}
