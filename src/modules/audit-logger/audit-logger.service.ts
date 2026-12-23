import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";

@Injectable()
export class AuditLoggerService {
  private readonly logger = new Logger(AuditLoggerService.name);

  constructor(private prisma: PrismaService) {}

  async log(
    action: string,
    entity: string,
    entityId: string,
    userId: string | null,
    changes: unknown,
  ) {
    try {
      await this.prisma.auditLog.create({
        data: {
          action,
          entity,
          entityId,
          userId,
          changes: changes as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      this.logger.error(
        "Failed to save audit log",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // 1. Ekta specific log delete
  async deleteById(id: string, adminId: string) {
    // deleteMany: record na thakle error throw kore na, count 0 dey
    const { count } = await this.prisma.auditLog.deleteMany({
      where: { id },
    });

    this.logger.warn(
      `Audit log ${id} deleted by admin ${adminId} (count: ${count})`,
    );
    return { deleted: count };
  }

  // 2. Kono entity r (optional: specific entityId r) sob log delete
  async deleteByEntity(entity: string, adminId: string, entityId?: string) {
    const { count } = await this.prisma.auditLog.deleteMany({
      where: { entity, ...(entityId ? { entityId } : {}) },
    });

    this.logger.warn(
      `Audit logs deleted by admin ${adminId}: entity=${entity}, entityId=${entityId ?? "ALL"}, count=${count}`,
    );
    return { deleted: count };
  }

  // 3. Retention cleanup: N din er purono log delete
  // ⚠️ createdAt field er naam tomar schema onujayi milao
  async deleteOlderThan(days: number, adminId: string | null = null) {
    if (!Number.isInteger(days) || days < 1) {
      throw new Error("days must be a positive integer");
    }

    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const { count } = await this.prisma.auditLog.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });

    this.logger.warn(
      `Audit logs older than ${days} days deleted (count: ${count}) by ${adminId ?? "system"}`,
    );

    // Cleanup nijei ekta audit event, tai eta rekhe dao
    await this.log("AUDIT_CLEANUP", "auditLog", "bulk", adminId, {
      days,
      cutoff,
      deleted: count,
    });

    return { deleted: count, cutoff };
  }
}
