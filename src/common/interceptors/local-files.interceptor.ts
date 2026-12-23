import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Type,
} from "@nestjs/common";
import { Observable } from "rxjs";
import * as path from "path";
import * as fs from "fs";
import sharp from "sharp";

interface CustomUploadFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

interface ExpressUploadRequest {
  file?: CustomUploadFile;
  files?: CustomUploadFile[];
  uploadedFileUrl?: string;
  uploadedFileUrls?: string[];
}

interface UploadOptions {
  folder: string;
  prefix?: string;
  width?: number;
  height?: number;
  quality?: number;
  withoutEnlargement?: boolean;
}

export function ImageUploadInterceptor(
  options: UploadOptions,
): Type<NestInterceptor> {
  @Injectable()
  class MixinImageUploadInterceptor implements NestInterceptor {
    async intercept(
      context: ExecutionContext,
      next: CallHandler,
    ): Promise<Observable<unknown>> {
      const ctx = context.switchToHttp();
      const request = ctx.getRequest<ExpressUploadRequest>();

      const singleFile = request.file;
      const multipleFiles = request.files;
      // if have file uploadedFileUrl and uploadedFileUrls set to empty array or empty string
      if (!singleFile && (!multipleFiles || multipleFiles.length === 0)) {
        return next.handle();
      }

      const folderName = options.folder;
      const filePrefix = options.prefix ?? "img";
      const targetWidth = options.width ?? 800;
      const targetHeight = options.height ?? 800;
      const quality = options.quality ?? 90;
      const withoutEnlargement = options.withoutEnlargement ?? true;

      const uploadDir = path.join(
        process.cwd(),
        "public",
        "uploads",
        folderName,
      );
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      // image resize & optimization
      const processImage = async (file: CustomUploadFile) => {
        const uniqueFilename = `${filePrefix}-${Date.now()}-${Math.round(Math.random() * 1e9)}.webp`;
        const outputPath = path.join(uploadDir, uniqueFilename);

        const isSvg =
          file.mimetype === "image/svg+xml" ||
          (file.originalname && file.originalname.toLowerCase().endsWith(".svg"));

        let pipeline = sharp(file.buffer, isSvg ? { density: 300 } : {});

        if (targetWidth || targetHeight) {
          pipeline = pipeline.resize(targetWidth, targetHeight, {
            fit: "inside",
            withoutEnlargement,
          });
        }

        await pipeline
          .toFormat("webp")
          .webp({ quality, effort: 6 })
          .toFile(outputPath);

        return `/uploads/${folderName}/${uniqueFilename}`;
      };

      // Bulk Upload
      if (multipleFiles && Array.isArray(multipleFiles)) {
        const uploadPromises = multipleFiles.map((file) => processImage(file));
        request.uploadedFileUrls = await Promise.all(uploadPromises);
      }
      // single file
      else if (singleFile) {
        request.uploadedFileUrl = await processImage(singleFile);
      }

      return next.handle();
    }
  }

  return MixinImageUploadInterceptor;
}
