import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateBannerDto } from "./dto/create-banner.dto";
import { UpdateBannerDto } from "./dto/update-banner.dto";

@Injectable()
export class BannersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateBannerDto) {
    this.validateTitles(dto.image_url, dto.titles);

    const bannerCount = await this.prisma.banner.count();

    if (bannerCount >= 8) {
      throw new BadRequestException("You cannot upload more than 8 banners.");
    }

    return await this.prisma.banner.create({ data: { ...dto } });
  }

  async findAllAdmin() {
    return await this.prisma.banner.findMany();
  }

  async update(id: string, dto: UpdateBannerDto) {
    if (dto.image_url || dto.titles) {
      const currentBanner = await this.prisma.banner.findUnique({
        where: { id },
        select: { image_url: true, titles: true },
      });

      if (!currentBanner) {
        throw new NotFoundException("Banner not found.");
      }

      this.validateTitles(
        dto.image_url ?? currentBanner.image_url,
        dto.titles ?? currentBanner.titles,
      );
    }

    return await this.prisma.banner.update({
      where: { id },
      data: { ...dto },
    });
  }

  async remove(id: string) {
    return await this.prisma.banner.delete({ where: { id } });
  }

  // For public site
  async getPublicBanners() {
    return await this.prisma.banner.findMany({
      where: { status: "active" },
      orderBy: { position: "desc" },
    });
  }

  private validateTitles(imageUrls: string[], titles?: string[]) {
    if (titles && titles.length !== imageUrls.length) {
      throw new BadRequestException(
        "The number of titles must match the number of banner images.",
      );
    }
  }
}
