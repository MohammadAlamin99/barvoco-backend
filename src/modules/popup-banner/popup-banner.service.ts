import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreatePopupBannerDto } from "./dto/create-popup-banner.dto";
import { UpdatePopupBannerDto } from "./dto/update-popup-banner.dto";

@Injectable()
export class PopupBannerService {
  constructor(private prisma: PrismaService) {}

  async create(createPopupBannerDto: CreatePopupBannerDto) {
    // If this banner is set to active, deactivate all others
    if (createPopupBannerDto.is_active) {
      await this.prisma.popupBanner.updateMany({
        where: { is_active: true },
        data: { is_active: false },
      });
    }

    return this.prisma.popupBanner.create({
      data: createPopupBannerDto,
    });
  }

  findAll() {
    return this.prisma.popupBanner.findMany({
      orderBy: { created_at: "desc" },
    });
  }

  async getActiveBanner() {
    return this.prisma.popupBanner.findFirst({
      where: { is_active: true },
    });
  }

  async findOne(id: string) {
    const banner = await this.prisma.popupBanner.findUnique({
      where: { id },
    });
    if (!banner) throw new NotFoundException("Popup banner not found");
    return banner;
  }

  async update(id: string, updatePopupBannerDto: UpdatePopupBannerDto) {
    await this.findOne(id); // Check if exists

    // If setting to active, deactivate others
    if (updatePopupBannerDto.is_active) {
      await this.prisma.popupBanner.updateMany({
        where: {
          is_active: true,
          id: { not: id },
        },
        data: { is_active: false },
      });
    }

    return this.prisma.popupBanner.update({
      where: { id },
      data: updatePopupBannerDto,
    });
  }

  async remove(id: string) {
    await this.findOne(id); // Check if exists
    return this.prisma.popupBanner.delete({
      where: { id },
    });
  }
}
