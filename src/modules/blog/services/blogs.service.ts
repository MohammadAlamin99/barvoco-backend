import {
  Injectable,
  ConflictException,
  NotFoundException,
  Inject,
} from "@nestjs/common";
import { Prisma, PostStatus } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { BlogQueryDto } from "../dto/blog-query.dto";
import { CreateBlogDto } from "../dto/create-blog.dto";
import { UpdateBlogDto } from "../dto/update-blog.dto";

@Injectable()
export class BlogsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {}

  private async getCacheKey(key: string): Promise<string> {
    let version = await this.cacheManager.get<string>("blog_cache_version");
    if (!version) {
      version = Date.now().toString();
      await this.cacheManager.set("blog_cache_version", version, 2592000000);
    }
    return `blogs:v${version}:${key}`;
  }
  private async clearBlogsCache() {
    const newVersion = Date.now().toString();
    await this.cacheManager.set("blog_cache_version", newVersion, 2592000000);
  }

  // get main banner
  async getMainBanner() {
    const cacheKey = await this.getCacheKey("main-banner");
    const cached = await this.cacheManager.get(cacheKey);
    if (cached) return cached;

    const banner = await this.prisma.blogMainBanner.findUnique({
      where: { type: "MAIN" },
    });

    const result = { success: true, image_url: banner?.image_url || null };
    await this.cacheManager.set(cacheKey, result, 3600000);
    return result;
  }

  // update main banner
  async updateMainBanner(imageUrl: string) {
    await this.prisma.blogMainBanner.upsert({
      where: { type: "MAIN" },
      update: { image_url: imageUrl },
      create: { type: "MAIN", image_url: imageUrl },
    });
    await this.clearBlogsCache();
    return { success: true };
  }

  // create banner
  async create(authorId: string, dto: CreateBlogDto) {
    const { product_ids, ...rest } = dto;
    const existing = await this.prisma.blog.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) throw new ConflictException("Blog slug must be unique");

    const blog = await this.prisma.blog.create({
      data: {
        ...rest,
        author: { connect: { id: authorId } },
        related_products: product_ids?.length
          ? { connect: product_ids.map((id) => ({ id })) }
          : undefined,
      },
    });

    await this.clearBlogsCache();
    return blog;
  }

  // get all blogs
  async findAll(query: BlogQueryDto, isAdmin: boolean = false) {
    const { page = 1, limit = 10, search, status } = query;
    const skip = (page - 1) * limit;

    const baseKey = `list:p${page}:l${limit}:s${search || ""}:st${status || ""}:adm${isAdmin}`;
    const cacheKey = await this.getCacheKey(baseKey);

    const cached = await this.cacheManager.get(cacheKey);
    if (cached) return cached;

    const where: Prisma.BlogWhereInput = {};
    if (search) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { meta_tag: { contains: search, mode: "insensitive" } },
      ];
    }
    if (!isAdmin) {
      where.status = PostStatus.PUBLISHED;
    } else if (status) {
      where.status = status;
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.blog.count({ where }),
      this.prisma.blog.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ order: "desc" }, { created_at: "desc" }],
        select: {
          id: true,
          title: true,
          slug: true,
          featured_image: true,
          youtube_link: true,
          meta_title: true,
          meta_tag: true,
          meta_description: true,
          status: true,
          order: true,
          view_count: true,
          author_id: true,
          created_at: true,
          updated_at: true,
          author: { select: { id: true, name: true, avatar: true } },
          related_products: {
            select: {
              id: true,
              name: true,
              slug: true,
              images: true,
              sell_price: true,
            },
          },
        },
      }),
    ]);

    const result = {
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      data,
    };
    await this.cacheManager.set(cacheKey, result, 600000);
    return result;
  }

  // get single blog by id
  async findById(id: string) {
    const cacheKey = await this.getCacheKey(`id:${id}`);
    const cached = await this.cacheManager.get(cacheKey);
    if (cached) return cached;

    const blog = await this.prisma.blog.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, name: true, avatar: true } },
        related_products: {
          select: {
            id: true,
            name: true,
            slug: true,
            images: true,
            sell_price: true,
          },
        },
      },
    });

    if (!blog) throw new NotFoundException("Blog post not found");
    await this.cacheManager.set(cacheKey, blog, 1800000);
    return blog;
  }

  // get single blog by slug
  async findBySlug(slug: string) {
    const cacheKey = await this.getCacheKey(`single:${slug}`);
    const cached = await this.cacheManager.get(cacheKey);
    if (cached) {
      this.prisma.blog
        .update({
          where: { id: (cached as { id: string }).id },
          data: { view_count: { increment: 1 } },
        })
        .catch(() => {});
      return cached;
    }

    const blog = await this.prisma.blog.findUnique({
      where: { slug, status: PostStatus.PUBLISHED },
      include: {
        author: { select: { id: true, name: true, avatar: true } },
        related_products: {
          select: {
            id: true,
            name: true,
            slug: true,
            images: true,
            sell_price: true,
          },
        },
      },
    });

    if (!blog) throw new NotFoundException("Blog post not found");

    this.prisma.blog
      .update({
        where: { id: blog.id },
        data: { view_count: { increment: 1 } },
      })
      .catch(() => {});
    await this.cacheManager.set(cacheKey, blog, 1800000);
    return blog;
  }

  // update blog
  async update(id: string, dto: UpdateBlogDto) {
    const { product_ids, ...rest } = dto;
    const updated = await this.prisma.blog.update({
      where: { id },
      data: {
        ...rest,
        related_products: product_ids
          ? { set: product_ids.map((id) => ({ id })) }
          : undefined,
      },
    });
    await this.clearBlogsCache();
    return updated;
  }

  async remove(id: string) {
    await this.prisma.blog.delete({ where: { id } });
    await this.clearBlogsCache();
    return { success: true };
  }

  async bulkDelete(ids: string[]) {
    await this.prisma.blog.deleteMany({ where: { id: { in: ids } } });
    await this.clearBlogsCache();
    return { success: true, count: ids.length };
  }
}
