// landing-page.service.ts
import {
  Injectable,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateLandingPageDto } from "./dto/landing-page.dto";

@Injectable()
export class LandingPageService {
  constructor(private prisma: PrismaService) {}

  private cleanData(dto: Partial<CreateLandingPageDto>) {
    const cleaned = { ...dto };

    // Filter out empty strings in showcase images array
    if (Array.isArray(cleaned.productImages)) {
      cleaned.productImages = cleaned.productImages.filter(
        (img) => typeof img === "string" && img.trim() !== "",
      );
    }

    return cleaned;
  }

  async saveLandingPage(dto: CreateLandingPageDto) {
    const cleanedDto = this.cleanData(dto) as CreateLandingPageDto;
    const { productId, slug, ...rest } = cleanedDto;

    // Check slug collision against other products
    const duplicate = await this.prisma.landingPage.findFirst({
      where: { slug, NOT: { productId } },
    });
    if (duplicate) {
      throw new ConflictException(
        "This URL slug is already used by another page",
      );
    }

    return await this.prisma.landingPage.upsert({
      where: { productId },
      update: { ...rest, slug },
      create: { ...cleanedDto },
    });
  }

  async getPageData(slug: string) {
    const page = await this.prisma.landingPage.findUnique({
      where: { slug },
      include: {
        product: true,
      },
    });

    if (!page) throw new NotFoundException("Marketing page not found");
    return page;
  }

  async updateLandingPage(id: string, dto: Partial<CreateLandingPageDto>) {
    const page = await this.prisma.landingPage.findUnique({ where: { id } });
    if (!page) throw new NotFoundException("Landing page not found to update");

    const cleanedDto = this.cleanData(dto);

    if (cleanedDto.slug) {
      const duplicate = await this.prisma.landingPage.findFirst({
        where: {
          slug: cleanedDto.slug,
          NOT: { id },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          "This URL slug is already in use by another page",
        );
      }
    }

    return await this.prisma.landingPage.update({
      where: { id },
      data: cleanedDto,
    });
  }

  async getByProductId(productId: string) {
    return await this.prisma.landingPage.findUnique({
      where: { productId },
    });
  }
}
