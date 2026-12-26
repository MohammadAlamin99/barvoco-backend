import {
  Injectable,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateCampaignDto } from "./dto/create-campaign.dto";
import { UpdateCampaignDto } from "./dto/update-campaign.dto";

export interface CampaignDiscount {
  campaign_id?: string;
  campaign_name?: string;
  discount_value: number;
  [key: string]: any;
}

@Injectable()
export class CampaignsService {
  constructor(private prisma: PrismaService) {}

  // campaigns.service.ts
  async getDiscountMapForProducts(productIds: string[]) {
    if (productIds.length === 0) return new Map();

    const now = new Date();

    const campaignProducts = await this.prisma.campaignProducts.findMany({
      where: {
        product_id: { in: productIds },
        campaign: {
          status: "active",
          AND: [
            { OR: [{ start_date: null }, { start_date: { lte: now } }] },
            { OR: [{ end_date: null }, { end_date: { gte: now } }] },
          ],
        },
      },
      include: { campaign: true },
      orderBy: { campaign: { priority: "asc" } },
    });

    const map = new Map<
      string,
      { campaign_id: string; campaign_name: string; discount_value: number }
    >();

    for (const cp of campaignProducts) {
      if (!map.has(cp.product_id)) {
        map.set(cp.product_id, {
          campaign_id: cp.campaign.id,
          campaign_name: cp.campaign.name,
          discount_value: Number(cp.campaign.discount_value), // Decimal -> number
        });
      }
    }

    return map;
  }
  calculateFinalPrice(
    sellPrice: number,
    discount?: { discount_value: number },
  ) {
    const price = Number(sellPrice);
    if (!discount) return price;

    const final = price - (price * discount.discount_value) / 100;
    return Math.max(Math.round(final * 100) / 100, 0);
  }

  /**
   * 1. Create Campaign
   */
  async create(dto: CreateCampaignDto) {
    const existing = await this.prisma.campaigns.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) throw new ConflictException("Campaign slug already exists");

    const { product_ids, ...data } = dto;
    const uniqueProductIds = [...new Set(product_ids || [])];

    return this.prisma.campaigns.create({
      data: {
        ...data,
        campaign_products: {
          create: uniqueProductIds.map((id) => ({ product_id: id })),
        },
      },
    });
  }

  /**
   * 2. Find All Campaigns (Admin Panel/Pagination)
   */
  async findAll(query: {
    page?: string | number;
    limit?: string | number;
    search?: string;
  }) {
    const page = query.page ? Number(query.page) : 1;
    const limit = query.limit ? Number(query.limit) : 10;
    const search = query.search ? String(query.search) : undefined;

    const skip = (page - 1) * limit;

    const where = search
      ? { name: { contains: search, mode: "insensitive" as const } }
      : {};

    const [total, data] = await this.prisma.$transaction([
      this.prisma.campaigns.count({ where }),
      this.prisma.campaigns.findMany({
        where,
        skip,
        take: limit,
        include: {
          _count: { select: { campaign_products: true } },
          campaign_products: {
            include: { product: { select: { images: true, name: true } } },
          },
        },
        orderBy: { created_at: "desc" },
      }),
    ]);

    return {
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      data,
    };
  }

  /**
   * 3. Find One (Public/Frontend View with optional pagination)
   */
  async findOne(
    idOrSlug: string,
    query?: { page?: number; limit?: number },
  ) {
    const decodedIdOrSlug = decodeURIComponent(idOrSlug);

    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        decodedIdOrSlug,
      );

    const visibleProductStatuses: any[] = ["PUBLISHED", "OUT_OF_STOCK"];

    const campaign = await this.prisma.campaigns.findUnique({
      where: isUuid ? { id: decodedIdOrSlug } : { slug: decodedIdOrSlug },
    });

    if (!campaign || campaign.status === "draft") {
      throw new NotFoundException(
        "Campaign not found or is currently inactive",
      );
    }

    const whereCampaignProducts = {
      campaign_id: campaign.id,
      product: {
        status: { in: visibleProductStatuses },
      },
    };

    const totalProducts = await this.prisma.campaignProducts.count({
      where: whereCampaignProducts,
    });

    const isPaginated = query?.page !== undefined || query?.limit !== undefined;
    const page = query?.page ? Math.max(Number(query.page), 1) : 1;
    const limit = query?.limit
      ? Math.max(Number(query.limit), 1)
      : isPaginated
        ? 20
        : undefined;
    const totalPages = limit ? Math.max(Math.ceil(totalProducts / limit), 1) : 1;

    const skip = limit ? (page - 1) * limit : undefined;
    const take = limit;

    const campaignProducts = await this.prisma.campaignProducts.findMany({
      where: whereCampaignProducts,
      skip,
      take,
      include: {
        product: {
          include: {
            brand: { select: { name: true } },
            _count: { select: { reviews: true } },
            reviews: { select: { rating: true } },
          },
        },
      },
      orderBy: { product: { created_at: "desc" } },
    });

    const products = campaignProducts.map((cp) => {
      const p = cp.product;
      const totalReviews = p._count?.reviews || 0;
      const avgRating =
        totalReviews > 0
          ? (
              p.reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews
            ).toFixed(1)
          : "0.0";

      return {
        ...p,
        avg_rating: avgRating,
        total_reviews: totalReviews,
        reviews: undefined,
        _count: undefined,
      };
    });

    return {
      ...campaign,
      products,
      campaign_products: undefined,
      pagination: {
        current_page: page,
        total_pages: totalPages,
        total_items: totalProducts,
        limit: limit || totalProducts,
        has_next_page: page < totalPages,
      },
    };
  }

  /**
   * 4. Find All Active (Home Page Slider/Grid)
   */
  async findAllActive() {
    const now = new Date();

    const activeCampaigns = await this.prisma.campaigns.findMany({
      where: {
        status: "active",
        AND: [
          { OR: [{ start_date: null }, { start_date: { lte: now } }] },
          { OR: [{ end_date: null }, { end_date: { gte: now } }] },
        ],
      },
      orderBy: { priority: "asc" },
      include: {
        campaign_products: {
          where: { product: { status: "PUBLISHED" } },
          include: {
            product: { select: { images: true } },
          },
        },
      },
    });

    return activeCampaigns.map((campaign) => ({
      id: campaign.id,
      name: campaign.name,
      slug: campaign.slug,
      banner_url: campaign.banner_url,
      image: campaign.image,
      discount_value: campaign.discount_value,
      is_free_delivery: campaign.is_free_delivery,
      end_date: campaign.end_date,
    }));
  }

  /**
   * 5. Update Campaign (Sync Products)
   */
  async update(id: string, dto: UpdateCampaignDto) {
    const campaign = await this.prisma.campaigns.findUnique({ where: { id } });
    if (!campaign) throw new NotFoundException("Campaign not found");

    const { product_ids, ...updateData } = dto;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.campaigns.update({
        where: { id },
        data: updateData,
      });

      if (product_ids !== undefined) {
        await tx.campaignProducts.deleteMany({ where: { campaign_id: id } });
        const uniqueIds = [...new Set(product_ids)];

        if (uniqueIds.length > 0) {
          await tx.campaignProducts.createMany({
            data: uniqueIds.map((pId) => ({
              campaign_id: id,
              product_id: pId,
            })),
          });
        }
      }
      return updated;
    });
  }

  /**
   * 6. Remove Campaign
   */
  async remove(id: string) {
    const campaign = await this.prisma.campaigns.findUnique({ where: { id } });
    if (!campaign) throw new NotFoundException("Campaign not found");

    return this.prisma.$transaction(async (tx) => {
      await tx.campaignProducts.deleteMany({ where: { campaign_id: id } });
      return tx.campaigns.delete({ where: { id } });
    });
  }
}
