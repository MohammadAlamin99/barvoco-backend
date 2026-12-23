import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { ProductsWriteService } from "./products-write.service";
import { AuditLoggerService } from "../audit-logger/audit-logger.service";
import { Prisma } from "@prisma/client";

@Injectable()
export class ProductsBulkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writeService: ProductsWriteService,
    private readonly auditLogger: AuditLoggerService,
  ) {}

  async remove(id: string, adminId?: string) {
    const product = await this.prisma.products.findUnique({ where: { id } });
    if (!product) throw new NotFoundException("Product not found!");

    try {
      await this.prisma.$transaction([
        this.prisma.cartItem.deleteMany({ where: { productId: id } }),
        this.prisma.products.delete({ where: { id } }),
      ]);
    } catch (e) {
      console.error("DELETE ERROR:", e);
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        console.error("CODE:", e.code, "META:", e.meta);
      }
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2003"
      ) {
        throw new ConflictException(
          "Product has existing orders and cannot be deleted. Deactivate it instead.",
        );
      }
      throw e;
    }
    await this.auditLogger.log("DELETE", "PRODUCT", id, adminId || "SYSTEM", {
      action: "PRODUCT_DELETED",
      productName: product.name,
    });
    await this.writeService.clearProductsCache();

    return {
      success: true,
      message: `Product '${product.name}' deleted successfully!`,
    };
  }

  async bulkDelete(ids: string[], adminId?: string) {
    if (!ids?.length) {
      return { success: true, message: "Nothing to delete" };
    }

    let deletedCount = 0;
    try {
      const [, deleteResult] = await this.prisma.$transaction([
        this.prisma.cartItem.deleteMany({ where: { productId: { in: ids } } }),
        this.prisma.products.deleteMany({ where: { id: { in: ids } } }),
      ]);
      deletedCount = deleteResult.count;
    } catch (e) {
      console.error("BULK DELETE ERROR:", e);
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        console.error("CODE:", e.code, "META:", e.meta);
      }
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2003"
      ) {
        throw new ConflictException(
          "Some products have existing orders and cannot be deleted.",
        );
      }
      throw e;
    }

    await this.auditLogger.log(
      "DELETE",
      "PRODUCT",
      "BULK",
      adminId || "SYSTEM",
      {
        action: "BULK_PRODUCT_DELETED",
        deletedIds: ids,
        count: deletedCount,
      },
    );
    await this.writeService.clearProductsCache();

    return {
      success: true,
      message: `${deletedCount} products deleted successfully!`,
    };
  }
}
