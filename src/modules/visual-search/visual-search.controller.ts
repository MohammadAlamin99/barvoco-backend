import {
  Controller,
  Get,
  Patch,
  Post,
  Body,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { VisualSearchService } from "./visual-search.service";
import { UpdateVisualSearchDto, TestVisualSearchKeyDto } from "./dto/update-visual-search.dto";

@Controller("visual-search")
export class VisualSearchController {
  constructor(private readonly service: VisualSearchService) {}

  @Get("settings")
  async getSettings() {
    return await this.service.getSettings();
  }

  @Get("settings/public")
  async getPublicSettings() {
    return await this.service.getPublicSettings();
  }

  @Patch("settings")
  async updateSettings(@Body() dto: UpdateVisualSearchDto) {
    return await this.service.updateSettings(dto);
  }

  @Post("test")
  async testKey(@Body() dto: TestVisualSearchKeyDto) {
    return await this.service.testKey(dto);
  }

  @Post("search")
  @UseInterceptors(FileInterceptor("image"))
  async searchByImage(@UploadedFile() file: Express.Multer.File) {
    return await this.service.searchByImage(file);
  }
}
