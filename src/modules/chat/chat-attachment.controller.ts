import {
  Controller,
  Post,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuthGuard } from "@nestjs/passport";
import { Request } from "express";
import { ImageUploadInterceptor } from "../../common/interceptors/local-files.interceptor";
import { UserRole } from "@prisma/client";

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    role: UserRole;
  };
  uploadedFileUrl?: string;
}

@Controller("chat/attachments")
export class ChatAttachmentController {
  @Post("upload")
  @UseGuards(AuthGuard("jwt"))
  @UseInterceptors(
    FileInterceptor("file"),
    ImageUploadInterceptor({
      folder: "chat-attachments",
      prefix: "chat",
      width: 1200,
    }),
  )
  uploadAttachment(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException("No file uploaded!");
    }

    return {
      url: req.uploadedFileUrl,
      type: file.mimetype.startsWith("image") ? "IMAGE" : "FILE",
    };
  }
}
