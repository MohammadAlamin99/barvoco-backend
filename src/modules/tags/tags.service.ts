import {
  Injectable,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateTagDto } from "./dto/create-tag.dto";
import { TagQueryDto } from "./dto/tag-query.dto";
import { UpdateTagDto } from "./dto/update-tag.dto";
import {
  BulkDeleteTagDto,
  UpdateTagPositionsDto,
  UpdateTagProductPositionsDto,
} from "./dto/bulk-tag.dto";
import {
  CampaignsService,
  CampaignDiscount,
} from "../campaigns/campaigns.service";

@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly campaignsService: CampaignsService,
  ) {}

  // 1. Create a new tag
  async create(dto: CreateTagDto) {
    const existingTag = await this.prisma.tags.findUnique({
      where: { slug: dto.slug },
    });

    if (existingTag) {
      throw new ConflictException("Tag slug must be unique!");
    }

    return this.prisma.tags.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        description: dto.description,
        image_url: dto.image_url,
        banner_url: dto.banner_url,
        is_flash_sale: dto.is_flash_sale,
        start_date: dto.start_date ? new Date(dto.start_date) : null,
        end_date: dto.end_date ? new Date(dto.end_date) : null,

        priority: dto.priority ?? 100,
        status: dto.status ?? "active",
        meta_title: dto.meta_title,
        meta_tags: dto.meta_tags,
        meta_description: dto.meta_description,
        show_on_home: dto.show_on_home ?? false,
        display_order: dto.display_order ?? 0,
        display_type: dto.display_type ?? "grid",
        slider_speed: dto.slider_speed ?? 3,
        desktop_count: dto.desktop_count ?? 5,
        phone_count: dto.phone_count ?? 4,
        desktop_columns: dto.desktop_columns ?? 5,
        phone_columns: dto.phone_columns ?? 2,
        desktop_padding_top: dto.desktop_padding_top ?? 16,
        desktop_padding_bottom: dto.desktop_padding_bottom ?? 16,
        phone_padding_top: dto.phone_padding_top ?? 16,
        phone_padding_bottom: dto.phone_padding_bottom ?? 16,

        product_tags: {
          create: dto.product_ids?.map((productId, index) => ({
            product: { connect: { id: productId } },
            position: index + 1,
          })),
        },
      },
      include: {
        _count: { select: { product_tags: true } },
      },
    });
  }

  // 2. Get All Tags (Admin View)
  async findAll(query: TagQueryDto) {
    const { page = 1, limit = 10, search, status } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.TagsWhereInput = {};

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { slug: { contains: search, mode: "insensitive" } },
      ];
    }

    if (status) {
      where.status = status;
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.tags.count({ where }),
      this.prisma.tags.findMany({
        where,
        skip,
        take: limit,
        orderBy: { priority: "asc" },
        include: {
          _count: { select: { product_tags: true } },
        },
      }),
    ]);

    return {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data,
    };
  }

  // 3. Find One Tag & Products (Storefront / Public view)
  async findOne(idOrSlug: string, page: number = 1, limit: number = 10) {
    const skip = (page - 1) * limit;
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        idOrSlug,
      );
    const activeStatuses: any[] = ["PUBLISHED", "OUT_OF_STOCK"];

    const tag = await this.prisma.tags.findUnique({
      where: isUuid ? { id: idOrSlug } : { slug: idOrSlug },
    });

    if (!tag) {
      throw new NotFoundException(
        `Tag with identifier '${idOrSlug}' not found`,
      );
    }

    const totalItems = await this.prisma.productTags.count({
      where: {
        tag_id: tag.id,
        product: { status: { in: activeStatuses } },
      },
    });

    const productTags = await this.prisma.productTags.findMany({
      where: {
        tag_id: tag.id,
        product: { status: { in: activeStatuses } },
      },
      include: {
        product: {
          include: {
            _count: { select: { reviews: true } },
            reviews: { select: { rating: true } },
            brand: { select: { name: true } },
            variants: { select: { id: true, images: true } },
          },
        },
      },
      skip: skip,
      take: limit,
      orderBy: [{ position: "asc" }, { product: { created_at: "desc" } }],
    });

    const products = productTags.map((pt) => {
      const p = pt.product;
      const totalReviews = p._count.reviews;
      const avgRating =
        totalReviews > 0
          ? p.reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews
          : 0;

      return {
        ...p,
        image: (Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : p.images) || ((p as any).variants?.[0]?.images?.[0] || (p as any).variants?.[0]?.images || (p as any).variants?.[0]?.image) || null,
        position: pt.position,
        avg_rating: avgRating.toFixed(1),
        total_reviews: totalReviews,
        reviews: undefined,
        _count: undefined,
      };
    });

    return {
      ...tag,
      pagination: {
        total_items: totalItems,
        current_page: page,
        per_page: limit,
        total_pages: Math.ceil(totalItems / limit),
      },
      products: products,
    };
  }

  // 4. Fully Dynamic Home Page (Including Flash Sale Banner & Timer)
  async getHomePage() {
    const sections = await this.prisma.tags.findMany({
      where: {
        show_on_home: true,
        status: "active",
      },
      orderBy: {
        display_order: "asc",
      },
      include: {
        product_tags: {
          where: {
            product: {
              status: {
                notIn: ["DRAFT", "INACTIVE"],
              },
            },
          },
          include: {
            product: {
              include: {
                reviews: { select: { rating: true } },
                variants: { select: { id: true, images: true } },
              },
            },
          },
        },
      },
    });

    // ১. প্রতিটি ট্যাগের আন্ডারে প্রোডাক্টগুলোকে ট্যাগ অনুযায়ী নির্দিষ্ট position থাকলে সেই অনুযায়ী, নতুবা Priority অনুযায়ী সাজিয়ে টপ ১৫টি ফিল্টার করা
    const formattedSections = sections.map((tag) => {
      const topProducts = tag.product_tags
        .sort((a, b) => {
          const posA = a.position ?? 0;
          const posB = b.position ?? 0;
          if (posA > 0 && posB > 0) {
            if (posA !== posB) return posA - posB;
          } else if (posA > 0) {
            return -1;
          } else if (posB > 0) {
            return 1;
          }

          // Priority বেশিটি আগে আসবে
          const priorityDiff =
            (b.product.priority ?? 0) - (a.product.priority ?? 0);
          if (priorityDiff !== 0) return priorityDiff;
          // Priority সমান হলে নতুন প্রোডাক্ট আগে আসবে
          return (
            new Date(b.product.created_at).getTime() -
            new Date(a.product.created_at).getTime()
          );
        })
        .slice(0, 15); // সর্বোচ্চ ১৫টি নেওয়া হলো

      return {
        ...tag,
        product_tags: topProducts,
      };
    });

    // ২. শুধুমাত্র ফিল্টার করা সেরা প্রোডাক্টগুলোর IDs নেওয়া হচ্ছে
    const allProductIds = [
      ...new Set(
        formattedSections.flatMap((tag) =>
          tag.product_tags.map((pt) => pt.product.id),
        ),
      ),
    ];

    // ৩. ক্যাম্পেইন ডিসকাউন্ট ম্যাপ কল
    const discountMap = (await this.campaignsService.getDiscountMapForProducts(
      allProductIds,
    )) as Map<string, CampaignDiscount>;

    // ৪. ফাইনাল রেসপন্স রিটার্ন
    return formattedSections.map((tag) => ({
      id: tag.id,
      title: tag.name,
      slug: tag.slug,
      display_order: tag.display_order,
      description: tag.description,
      meta_title: tag.meta_title,
      meta_tags: tag.meta_tags,
      meta_description: tag.meta_description,
      banner_url: tag.banner_url,
      is_flash_sale: tag.is_flash_sale,
      end_date: tag.end_date,
      display_type: tag.display_type ?? "grid",
      slider_speed: tag.slider_speed ?? 3,
      desktop_count: tag.desktop_count ?? 5,
      phone_count: tag.phone_count ?? 4,
      desktop_columns: tag.desktop_columns ?? 5,
      phone_columns: tag.phone_columns ?? 2,
      desktop_padding_top: tag.desktop_padding_top ?? 16,
      desktop_padding_bottom: tag.desktop_padding_bottom ?? 16,
      phone_padding_top: tag.phone_padding_top ?? 16,
      phone_padding_bottom: tag.phone_padding_bottom ?? 16,

      products: tag.product_tags.map((pt) => {
        const p = pt.product;
        const totalReviews = p.reviews.length;
        const avgRating =
          totalReviews > 0
            ? p.reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews
            : 0.0;

        const regularPrice = Number(p.regular_price);
        const sellPrice = Number(p.sell_price);
        const discount =
          regularPrice > 0 && regularPrice > sellPrice
            ? Math.round(((regularPrice - sellPrice) / regularPrice) * 100)
            : 0;
        const campaignDiscount = discountMap.get(p.id);

        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          image:
            (Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : p.images) || ((p as any).variants?.[0]?.images?.[0] || (p as any).variants?.[0]?.images || (p as any).variants?.[0]?.image) || null,
          variants: (p as any).variants,
          price: sellPrice,
          old_price: regularPrice,
          discount_tag: discount > 0 ? `${discount}% OFF` : null,
          campaign_discount: campaignDiscount || null,
          final_price: campaignDiscount
            ? this.campaignsService.calculateFinalPrice(
                sellPrice,
                campaignDiscount,
              )
            : sellPrice,
          rating: avgRating.toFixed(1),
          review_count: totalReviews,
          stock_status: p.quantity > 0 ? "In Stock" : "Out of Stock",
          quantity_left: p.quantity,
        };
      }),
    }));
  }

  // 5. Update Tag
  async update(id: string, dto: UpdateTagDto) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        id,
      );

    // Check existence
    const tag = await this.prisma.tags.findUnique({
      where: isUuid ? { id } : { slug: id },
    });
    if (!tag) throw new NotFoundException("Tag not found");

    if (dto.slug) {
      const existingSlug = await this.prisma.tags.findFirst({
        where: { slug: dto.slug, NOT: { id: tag.id } },
      });
      if (existingSlug)
        throw new ConflictException("Tag slug is already in use!");
    }

    const { product_ids, ...updateData } = dto;

    return this.prisma.$transaction(async (tx) => {
      const updatedTag = await tx.tags.update({
        where: { id: tag.id },
        data: {
          ...updateData,
          start_date: dto.start_date ? new Date(dto.start_date) : undefined,
          end_date: dto.end_date ? new Date(dto.end_date) : undefined,
        },
      });

      if (product_ids !== undefined) {
        await tx.productTags.deleteMany({ where: { tag_id: tag.id } });
        if (product_ids.length > 0) {
          await tx.productTags.createMany({
            data: product_ids.map((prodId, idx) => ({
              tag_id: tag.id,
              product_id: prodId,
              position: idx + 1,
            })),
          });
        }
      }
      return updatedTag;
    });
  }

  // 6. Bulk Update Positions
  async updatePositions(dto: UpdateTagPositionsDto) {
    const updates = dto.positions.map((item) =>
      this.prisma.tags.update({
        where: { id: item.id },
        data: { priority: item.position },
      }),
    );
    await this.prisma.$transaction(updates);
    return { success: true, message: "Tag priorities updated successfully!" };
  }

  // 7. Bulk Delete Tags
  async bulkDelete(dto: BulkDeleteTagDto) {
    await this.prisma.tags.deleteMany({ where: { id: { in: dto.ids } } });
    return { success: true, message: "Selected tags deleted successfully!" };
  }

  // 8. Single Delete Tag
  async remove(id: string) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        id,
      );
    const tag = await this.prisma.tags.findUnique({
      where: isUuid ? { id } : { slug: id },
    });
    if (!tag) throw new NotFoundException("Tag not found");

    await this.prisma.tags.delete({ where: { id: tag.id } });
    return {
      success: true,
      message: `Tag '${tag.name}' deleted successfully!`,
    };
  }

  // 9. Get Tag Products with search, pagination, and show all
  async getTagProducts(
    tagId: string,
    query: { page?: number; limit?: number; search?: string; all?: boolean },
  ) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        tagId,
      );
    const tag = await this.prisma.tags.findUnique({
      where: isUuid ? { id: tagId } : { slug: tagId },
    });
    if (!tag) throw new NotFoundException("Tag not found");

    const where: Prisma.ProductTagsWhereInput = {
      tag_id: tag.id,
    };

    if (query.search?.trim()) {
      where.product = {
        OR: [
          { name: { contains: query.search.trim(), mode: "insensitive" } },
          { slug: { contains: query.search.trim(), mode: "insensitive" } },
          { sku: { contains: query.search.trim(), mode: "insensitive" } },
        ],
      };
    }

    const total = await this.prisma.productTags.count({ where });

    const page = query.page && query.page > 0 ? query.page : 1;
    const isAll = !!query.all;
    const limit = isAll
      ? 5000
      : query.limit && query.limit > 0
        ? query.limit
        : 20;
    const skip = isAll ? 0 : (page - 1) * limit;

    const items = await this.prisma.productTags.findMany({
      where,
      include: {
        product: {
          include: {
            category: { select: { id: true, name: true, slug: true } },
            brand: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ position: "asc" }, { product: { created_at: "desc" } }],
      skip,
      take: limit,
    });

    const products = items.map((pt, idx) => ({
      ...pt.product,
      position: pt.position || skip + idx + 1,
      product_id: pt.product_id,
      tag_id: pt.tag_id,
    }));

    return {
      tag: {
        id: tag.id,
        name: tag.name,
        slug: tag.slug,
      },
      data: products,
      meta: {
        total,
        page: isAll ? 1 : page,
        limit: isAll ? total : limit,
        totalPages: isAll ? 1 : Math.ceil(total / limit),
      },
    };
  }

  // 10. Update product positions for Tag (for drag & drop)
  async updateProductPositions(
    tagId: string,
    dto: UpdateTagProductPositionsDto,
  ) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        tagId,
      );
    const tag = await this.prisma.tags.findUnique({
      where: isUuid ? { id: tagId } : { slug: tagId },
    });
    if (!tag) throw new NotFoundException("Tag not found");

    const positionsToUpdate: Array<{ product_id: string; position: number }> =
      [];

    if (dto.positions && Array.isArray(dto.positions)) {
      positionsToUpdate.push(...dto.positions);
    } else if (dto.product_ids && Array.isArray(dto.product_ids)) {
      dto.product_ids.forEach((pid, idx) => {
        positionsToUpdate.push({ product_id: pid, position: idx + 1 });
      });
    }

    if (positionsToUpdate.length === 0) {
      return { success: true, message: "No positions to update" };
    }

    await this.prisma.$transaction(
      positionsToUpdate.map((item) =>
        this.prisma.productTags.updateMany({
          where: { tag_id: tag.id, product_id: item.product_id },
          data: { position: item.position },
        }),
      ),
    );

    return {
      success: true,
      message: "Tag product positions updated successfully!",
    };
  }

  // 11. Add products to tag
  async addProductsToTag(tagId: string, productIds: string[]) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        tagId,
      );
    const tag = await this.prisma.tags.findUnique({
      where: isUuid ? { id: tagId } : { slug: tagId },
    });
    if (!tag) throw new NotFoundException("Tag not found");

    const currentMax = await this.prisma.productTags.aggregate({
      where: { tag_id: tag.id },
      _max: { position: true },
    });
    let nextPos = (currentMax._max.position ?? 0) + 1;

    const existing = await this.prisma.productTags.findMany({
      where: { tag_id: tag.id, product_id: { in: productIds } },
      select: { product_id: true },
    });
    const existingSet = new Set(existing.map((e) => e.product_id));
    const toAdd = productIds.filter((pid) => !existingSet.has(pid));

    if (toAdd.length > 0) {
      await this.prisma.productTags.createMany({
        data: toAdd.map((pid) => ({
          tag_id: tag.id,
          product_id: pid,
          position: nextPos++,
        })),
        skipDuplicates: true,
      });
    }

    return {
      success: true,
      added: toAdd.length,
      message: `Added ${toAdd.length} products to tag`,
    };
  }

  // 12. Remove single product from tag
  async removeProductFromTag(tagId: string, productId: string) {
    const isUuid =
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        tagId,
      );
    const tag = await this.prisma.tags.findUnique({
      where: isUuid ? { id: tagId } : { slug: tagId },
    });
    if (!tag) throw new NotFoundException("Tag not found");

    await this.prisma.productTags.deleteMany({
      where: { tag_id: tag.id, product_id: productId },
    });

    return { success: true, message: "Product removed from tag" };
  }
}
