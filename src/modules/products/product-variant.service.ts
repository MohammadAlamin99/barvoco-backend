function formatVariantLabel(attributes: any, sku?: string): string {
  if (
    typeof attributes === "object" &&
    attributes !== null &&
    !Array.isArray(attributes)
  ) {
    const vals = Object.values(attributes).filter(
      (v) => v !== undefined && v !== null && v !== "",
    );
    if (vals.length > 0) return vals.join(" / ");
  }
  return sku || "Variant";
}

import {
  Injectable,
  NotFoundException,
  Inject,
  ConflictException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { UpdateVariantDto } from "./dto/update-variant.dto";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { Prisma } from "@prisma/client";
import { AuditLoggerService } from "../audit-logger/audit-logger.service";

@Injectable()
export class ProductVariantService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly auditLogger: AuditLoggerService,
  ) {}

  // clear cache
  async clearProductsCache() {
    try {
      if (typeof this.cacheManager.clear === "function") {
        await this.cacheManager.clear();
        console.log("✅ Product cache cleared (variant service)");
        return;
      }
      console.warn("⚠️ cacheManager.clear() not found — cache not cleared!");
    } catch (e) {
      console.error("Redis product clear error:", e);
    }
  }

  private async syncProductQuantity(productId: string) {
    const allVariants = await this.prisma.productVariants.findMany({
      where: { product_id: productId },
    });
    const totalStock = allVariants.reduce((sum, v) => sum + v.stock, 0);

    await this.prisma.products.update({
      where: { id: productId },
      data: { quantity: totalStock },
    });
  }

  // update variant
  async updateVariant(
    variantId: string,
    dto: UpdateVariantDto,
    adminId?: string,
  ) {
    const variant = await this.prisma.productVariants.findUnique({
      where: { id: variantId },
    });

    if (!variant) throw new NotFoundException("Variant not found");

    const updatedVariant = await this.prisma.productVariants.update({
      where: { id: variantId },
      data: {
        // new attribuete
        ...(dto.attributes && {
          attributes: dto.attributes as unknown as Prisma.InputJsonValue,
        }),
        stock: dto.stock ?? variant.stock,
        price: dto.price ?? variant.price,
        sku: dto.sku ?? variant.sku,
        images: dto.images ?? variant.images,
      },
    });

    // stock update and sync
    if (dto.stock !== undefined) {
      await this.syncProductQuantity(variant.product_id);
    }
    // audit log

    const parentProduct = await this.prisma.products.findUnique({
      where: { id: variant.product_id },
      select: { name: true },
    });

    const variantLabel = formatVariantLabel(
      updatedVariant.attributes ?? variant.attributes,
      updatedVariant.sku || variant.sku,
    );

    await this.auditLogger.log(
      "UPDATE",
      "PRODUCT",
      variant.product_id,
      adminId || "SYSTEM",
      {
        action: "VARIANT_UPDATED",
        productName: parentProduct?.name || "Product",
        variantName: variantLabel,
        variantId,
        sku: updatedVariant.sku || variant.sku,
        previousData: {
          stock: variant.stock,
          price: Number(variant.price),
          quantity: variant.stock,
          sell_price: Number(variant.price),
          sku: variant.sku,
        },
        newData: {
          stock: updatedVariant.stock,
          price: Number(updatedVariant.price),
          quantity: updatedVariant.stock,
          sell_price: Number(updatedVariant.price),
          sku: updatedVariant.sku,
        },
        changes: dto,
      },
    );
    await this.clearProductsCache();
    return { success: true, message: "Variant updated", data: updatedVariant };
  }

  // delete variant
  async deleteVariant(variantId: string, adminId?: string) {
    const variant = await this.prisma.productVariants.findUnique({
      where: { id: variantId },
    });

    if (!variant) throw new NotFoundException("Variant not found");

    try {
      await this.prisma.$transaction([
        // cart theke oi variant-er item soriye dao
        this.prisma.cartItem.deleteMany({ where: { variantId } }),
        // inventory log-er history rakhte variant_id null koro
        this.prisma.inventoryLogs.updateMany({
          where: { variant_id: variantId },
          data: { variant_id: null },
        }),
        this.prisma.productVariants.delete({ where: { id: variantId } }),
      ]);
    } catch (e) {
      console.error("VARIANT DELETE ERROR:", e);
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2003"
      ) {
        throw new ConflictException(
          "Variant has existing orders and cannot be deleted.",
        );
      }
      throw e;
    }

    await this.syncProductQuantity(variant.product_id);

    await this.auditLogger.log(
      "DELETE",
      "PRODUCT_VARIANT",
      variantId,
      adminId || "SYSTEM",
      {
        action: "VARIANT_DELETED",
        productId: variant.product_id,
      },
    );
    await this.clearProductsCache();

    return { success: true, message: "Variant deleted successfully" };
  }
}
