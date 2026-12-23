// src/modules/audit-logs/audit-logs.controller.ts
import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { UserRole } from "@prisma/client";
import type { Request } from "express";
import { PrismaService } from "src/prisma/prisma.service";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { AuditLoggerService } from "./audit-logger.service";

interface AuthenticatedRequest extends Request {
  user: { id?: string; sub?: string };
}

@Controller("audit-logs")
@UseGuards(AuthGuard("jwt"), RolesGuard)
@Roles(UserRole.ADMIN)
export class AuditLogsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogger: AuditLoggerService,
  ) {}

  @Get()
  async findAll(
    @Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query("limit", new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    const safePage = Math.max(page, 1);
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const skip = (safePage - 1) * safeLimit;

    const [logs, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        skip,
        take: safeLimit,
      }),
      this.prisma.auditLog.count(),
    ]);

    // 1. Gather all unique user IDs
    const userIds = Array.from(
      new Set(logs.map((l) => l.userId).filter(Boolean)),
    ) as string[];

    // 2. Gather entity IDs for orders and products
    const orderIds = Array.from(
      new Set(
        logs
          .filter((l) => l.entity?.toUpperCase() === "ORDER" && l.entityId)
          .map((l) => l.entityId),
      ),
    );

    const productIds = Array.from(
      new Set(
        logs
          .filter(
            (l) =>
              l.entity?.toUpperCase() === "PRODUCT" &&
              l.entityId &&
              l.entityId !== "BULK",
          )
          .map((l) => l.entityId),
      ),
    );

    const [users, orders, products] = await Promise.all([
      userIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              name: true,
              email: true,
              avatar: true,
              role: true,
            },
          })
        : [],
      orderIds.length > 0
        ? this.prisma.orders.findMany({
            where: { id: { in: orderIds } },
            select: {
              id: true,
              order_number: true,
              customer_name: true,
              customer_phone: true,
              status: true,
              payment_status: true,
            },
          })
        : [],
      productIds.length > 0
        ? this.prisma.products.findMany({
            where: { id: { in: productIds } },
            select: {
              id: true,
              name: true,
              sku: true,
              slug: true,
              sell_price: true,
            },
          })
        : [],
    ]);

    const userMap: Record<string, any> = {};
    for (const u of users) {
      userMap[u.id] = u;
    }

    const orderMap: Record<string, any> = {};
    for (const o of orders) {
      orderMap[o.id] = o;
    }

    const productMap: Record<string, any> = {};
    for (const p of products) {
      productMap[p.id] = p;
    }

    const enrichedLogs = logs.map((log) => {
      const order =
        log.entity?.toUpperCase() === "ORDER" && log.entityId
          ? orderMap[log.entityId]
          : null;
      const product =
        log.entity?.toUpperCase() === "PRODUCT" && log.entityId
          ? productMap[log.entityId]
          : null;

      const user = log.userId ? (userMap[log.userId] ?? null) : null;

      return {
        ...log,
        user,
        entityDetails: order
          ? {
              type: "ORDER",
              orderNumber: order.order_number,
              customerName: order.customer_name,
              customerPhone: order.customer_phone,
              status: order.status,
              paymentStatus: order.payment_status,
            }
          : product
            ? {
                type: "PRODUCT",
                productName: product.name,
                sku: product.sku,
                slug: product.slug,
                price: product.sell_price,
              }
            : null,
      };
    });

    return {
      success: true,
      data: enrichedLogs,
      meta: { total, page: safePage, limit: safeLimit },
    };
  }

  @Delete("cleanup")
  async cleanup(
    @Query("days", ParseIntPipe) days: number,
    @Req() req: AuthenticatedRequest,
  ) {
    if (days < 1) {
      throw new BadRequestException("days must be at least 1");
    }

    const result = await this.auditLogger.deleteOlderThan(
      days,
      this.adminId(req),
    );
    return { success: true, ...result };
  }

  @Delete("entity/:entity")
  async deleteByEntity(
    @Param("entity") entity: string,
    @Query("entityId") entityId: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.auditLogger.deleteByEntity(
      entity,
      this.adminId(req),
      entityId,
    );
    return { success: true, ...result };
  }

  @Delete(":id")
  async deleteOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    const result = await this.auditLogger.deleteById(id, this.adminId(req));
    return { success: true, ...result };
  }

  private adminId(req: AuthenticatedRequest): string {
    const id = req.user.id ?? req.user.sub;
    if (!id) {
      throw new UnauthorizedException();
    }
    return id;
  }
}
