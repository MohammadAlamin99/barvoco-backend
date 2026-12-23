import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateProductRequestDto } from "./dto/create-product-request.dto";
import { UpdateProductRequestDto } from "./dto/update-product-request.dto";
import { QueryProductRequestDto } from "./dto/query-product-request.dto";

@Injectable()
export class ProductRequestService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    dto: CreateProductRequestDto,
    userId?: string,
    uploadedFileUrl?: string,
  ) {
    const finalImage = uploadedFileUrl || dto.image || null;

    return await this.prisma.productRequest.create({
      data: {
        product_name: dto.product_name.trim(),
        description: dto.description.trim(),
        phone: dto.phone.trim(),
        image: finalImage,
        user_id: userId || null,
        status: "PENDING",
      },
    });
  }

  async findAllAdmin(query: QueryProductRequestDto) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Number(query.limit) || 10);
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.status && query.status.toUpperCase() !== "ALL") {
      where.status = query.status.toUpperCase();
    }

    if (query.search && query.search.trim()) {
      const search = query.search.trim();
      where.OR = [
        { product_name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }

    const [
      items,
      total,
      pendingCount,
      contactedCount,
      completedCount,
      cancelledCount,
    ] = await Promise.all([
      this.prisma.productRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        include: {
          user: {
            select: { id: true, name: true, email: true, phone: true },
          },
        },
      }),
      this.prisma.productRequest.count({ where }),
      this.prisma.productRequest.count({ where: { status: "PENDING" } }),
      this.prisma.productRequest.count({ where: { status: "CONTACTED" } }),
      this.prisma.productRequest.count({ where: { status: "COMPLETED" } }),
      this.prisma.productRequest.count({ where: { status: "CANCELLED" } }),
    ]);

    const allRequestsCount =
      pendingCount + contactedCount + completedCount + cancelledCount;

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      summary: {
        total: allRequestsCount,
        pending: pendingCount,
        contacted: contactedCount,
        completed: completedCount,
        cancelled: cancelledCount,
      },
    };
  }

  async findOne(id: string) {
    const item = await this.prisma.productRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, name: true, email: true, phone: true },
        },
      },
    });

    if (!item) {
      throw new NotFoundException(`Product request with id ${id} not found`);
    }

    return item;
  }

  async update(id: string, dto: UpdateProductRequestDto) {
    const item = await this.prisma.productRequest.findUnique({
      where: { id },
    });

    if (!item) {
      throw new NotFoundException(`Product request with id ${id} not found`);
    }

    return await this.prisma.productRequest.update({
      where: { id },
      data: {
        ...(dto.status && { status: dto.status.toUpperCase() }),
        ...(dto.admin_note !== undefined && { admin_note: dto.admin_note }),
      },
    });
  }

  async remove(id: string) {
    const item = await this.prisma.productRequest.findUnique({
      where: { id },
    });

    if (!item) {
      throw new NotFoundException(`Product request with id ${id} not found`);
    }

    await this.prisma.productRequest.delete({
      where: { id },
    });

    return { success: true, message: "Product request removed successfully" };
  }
}
