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
  ConflictException,
  NotFoundException,
  Inject,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateProductDto } from "./dto/create-product.dto";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";
import { InventoryLogType, Prisma } from "@prisma/client";
import { AuditLoggerService } from "../audit-logger/audit-logger.service";

@Injectable()
export class ProductsWriteService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private readonly auditLogger: AuditLoggerService,
  ) {}

  async clearProductsCache() {
    try {
      // cache-manager v5+ e reset() ke rename kore clear() kora hoyeche
      if (typeof this.cacheManager.clear === "function") {
        await this.cacheManager.clear();
        console.log("✅ Product cache cleared via cacheManager.clear()");
        return;
      }
      console.warn("⚠️ cacheManager.clear() not found — cache not cleared!");
    } catch (e) {
      console.error("Redis product clear error:", e);
    }
  }

  // Core Create Product Engine
  async create(dto: CreateProductDto, adminId?: string) {
    const existingSlug = await this.prisma.products.findUnique({
      where: { slug: dto.slug },
    });
    if (existingSlug)
      throw new ConflictException("Product slug already exists!");

    const allCategoryIds = Array.from(
      new Set([
        ...(dto.category_ids ?? []),
        ...(dto.category_id ? [dto.category_id] : []),
      ]),
    ).filter(Boolean);

    const primaryCategoryId = dto.category_id || allCategoryIds[0] || null;

    const newProduct = await this.prisma.$transaction(async (tx) => {
      const product = await tx.products.create({
        data: {
          category_id: primaryCategoryId,
          brand_id: dto.brand_id ?? null,
          name: dto.name,
          slug: dto.slug,
          short_description: dto.short_description ?? null,
          description: dto.description,
          cost_price: dto.cost_price ?? 0.0,
          regular_price: dto.regular_price,
          sell_price: dto.sell_price,
          meta_title: dto.meta_title ?? null,
          meta_tags: dto.meta_tags ?? null,
          meta_description: dto.meta_description ?? null,
          search_tags: dto.search_tags ?? null,
          priority: dto.priority ?? 100,
          quantity: dto.is_variant_mandatory ? 0 : (dto.quantity ?? 0),
          unit_id: dto.unit_id ?? null,
          warranty: dto.warranty ?? null,
          sku: dto.sku ?? null,
          barcode: dto.barcode ?? null,
          status: dto.status ?? "DRAFT",
          is_variant_mandatory: dto.is_variant_mandatory ?? false,
          shipping_type: dto.shipping_type ?? "DEFAULT",
          images: (dto.images as unknown as Prisma.InputJsonValue) ?? null,
          real_images:
            (dto.real_images as unknown as Prisma.InputJsonValue) ?? null,
          video_urls:
            (dto.video_urls as unknown as Prisma.InputJsonValue) ?? null,
          suppliers: dto.supplier_ids?.length
            ? { connect: dto.supplier_ids.map((id) => ({ id })) }
            : undefined,
          specifications:
            (dto.specifications as unknown as Prisma.InputJsonValue) ?? null,
          faqs: (dto.faqs as unknown as Prisma.InputJsonValue) ?? null,
          shipping_config:
            (dto.shipping_config as unknown as Prisma.InputJsonValue) ?? null,
        },
      });

      if (allCategoryIds.length > 0) {
        await tx.productCategories.createMany({
          data: allCategoryIds.map((catId, idx) => ({
            product_id: product.id,
            category_id: catId,
            position: idx + 1,
          })),
          skipDuplicates: true,
        });
      }

      if (dto.tag_ids && dto.tag_ids.length > 0) {
        await tx.productTags.createMany({
          data: dto.tag_ids.map((tagId) => ({
            product_id: product.id,
            tag_id: tagId,
          })),
        });
      }

      if (dto.variants && dto.variants.length > 0) {
        let totalVariantStock = 0;
        for (const variantData of dto.variants) {
          const variant = await tx.productVariants.create({
            data: {
              product_id: product.id,
              attributes:
                variantData.attributes as unknown as Prisma.InputJsonValue,
              stock: variantData.stock,
              sku: variantData.sku,
              price: variantData.price,
              images: (variantData.images as string[]) ?? [],
            },
          });
          totalVariantStock += variantData.stock;

          if (variantData.stock > 0) {
            const variantName = variantData.attributes
              ? variantData.attributes.map((a) => a.value).join(" / ")
              : "Unknown Variant";

            await tx.inventoryLogs.create({
              data: {
                product_id: product.id,
                variant_id: variant.id,
                type: InventoryLogType.STOCK_IN,
                quantity_change: variantData.stock,
                previous_stock: 0,
                current_stock: variantData.stock,
                note: `Initial stock in for variant: ${variantName}`,
                performed_by: adminId ?? null,
              },
            });
          }
        }
        await tx.products.update({
          where: { id: product.id },
          data: { quantity: totalVariantStock },
        });
      } else {
        const baseQuantity = dto.quantity ?? 0;
        if (baseQuantity > 0) {
          await tx.inventoryLogs.create({
            data: {
              product_id: product.id,
              variant_id: null,
              type: InventoryLogType.STOCK_IN,
              quantity_change: baseQuantity,
              previous_stock: 0,
              current_stock: baseQuantity,
              note: "Initial stock in for base product",
              performed_by: adminId ?? null,
            },
          });
        }
      }
      return product;
    });
    await this.auditLogger.log(
      "CREATE",
      "PRODUCT",
      newProduct.id,
      adminId || "SYSTEM",
      {
        action: "PRODUCT_CREATED",
        productName: newProduct.name,
        slug: newProduct.slug,
        sell_price: newProduct.sell_price,
        regular_price: newProduct.regular_price,
        quantity: newProduct.quantity,
        sku: newProduct.sku,
        data: dto,
      },
    );

    await this.clearProductsCache();

    return {
      success: true,
      message: "Product initialized successfully!",
      data: newProduct,
    };
  }

  // Product Update
  async update(id: string, dto: Partial<CreateProductDto>, adminId?: string) {
    // check product exists
    const product = await this.prisma.products.findUnique({ where: { id } });
    if (!product) throw new NotFoundException("Product not found for update");

    const {
      tag_ids,
      category_ids,
      category_id,
      variants,
      supplier_ids,
      slug,
      sku,
      search_tags,
      ...cleanData
    } = dto;

    // check if slug already exists
    if (slug && slug !== product.slug) {
      const existingSlug = await this.prisma.products.findUnique({
        where: { slug },
      });
      if (existingSlug)
        throw new ConflictException("Product slug already exists!");
    }

    // check main product sku
    if (sku && sku !== product.sku) {
      const existingSku = await this.prisma.products.findUnique({
        where: { sku },
      });
      if (existingSku)
        throw new ConflictException("Main Product SKU already exists!");
    }

    const recordedVariantDiffs: any[] = [];

    const updatedProduct = await this.prisma.$transaction(async (tx) => {
      //  // main product table update
      const updated = await tx.products.update({
        where: { id },
        data: {
          ...cleanData,
          meta_tags:
            cleanData.meta_tags !== undefined ? cleanData.meta_tags : undefined,
          search_tags: search_tags !== undefined ? search_tags : undefined,
          slug,
          sku,
          shipping_config: dto.shipping_config
            ? (dto.shipping_config as unknown as Prisma.InputJsonValue)
            : undefined,
          images: dto.images
            ? (dto.images as unknown as Prisma.InputJsonValue)
            : undefined,
          real_images:
            dto.real_images !== undefined
              ? (dto.real_images as unknown as Prisma.InputJsonValue)
              : undefined,
          suppliers: supplier_ids
            ? { set: supplier_ids.map((id) => ({ id })) }
            : undefined,
        },
      });

      // Category update
      if (category_ids !== undefined || category_id !== undefined) {
        let newCatIds: string[] = [];
        if (category_ids !== undefined) {
          newCatIds = Array.from(
            new Set([...category_ids, ...(category_id ? [category_id] : [])]),
          ).filter(Boolean);
        } else if (category_id) {
          newCatIds = [category_id];
        }

        const primaryCatId =
          category_id !== undefined
            ? category_id
            : newCatIds.length > 0
              ? newCatIds[0]
              : null;

        await tx.products.update({
          where: { id },
          data: { category_id: primaryCatId },
        });

        await tx.productCategories.deleteMany({ where: { product_id: id } });
        if (newCatIds.length > 0) {
          await tx.productCategories.createMany({
            data: newCatIds.map((catId, idx) => ({
              product_id: id,
              category_id: catId,
              position: idx + 1,
            })),
            skipDuplicates: true,
          });
        }
      }

      //  // tag update
      if (tag_ids !== undefined) {
        await tx.productTags.deleteMany({ where: { product_id: id } });
        if (tag_ids.length > 0) {
          await tx.productTags.createMany({
            data: tag_ids.map((tagId) => ({ product_id: id, tag_id: tagId })),
          });
        }
      }

      if (variants !== undefined) {
        const existing = await tx.productVariants.findMany({
          where: { product_id: id },
        });

        for (const v of variants) {
          const vid = (v as { id?: string }).id;
          const oldVar = vid ? existing.find((e) => e.id === vid) : null;
          const label = formatVariantLabel(v.attributes, v.sku);
          if (oldVar) {
            const stockChanged = oldVar.stock !== v.stock;
            const priceChanged = Number(oldVar.price) !== Number(v.price);
            if (stockChanged || priceChanged) {
              recordedVariantDiffs.push({
                name: label,
                sku: v.sku,
                oldStock: stockChanged ? oldVar.stock : undefined,
                newStock: stockChanged ? v.stock : undefined,
                oldPrice: priceChanged ? Number(oldVar.price) : undefined,
                newPrice: priceChanged ? Number(v.price) : undefined,
              });
            }
          } else {
            recordedVariantDiffs.push({
              name: label,
              sku: v.sku,
              isNew: true,
              newStock: v.stock,
              newPrice: Number(v.price),
            });
          }
        }
        const incomingIds = new Set(
          variants
            .map((v) => (v as { id?: string }).id)
            .filter((x): x is string => !!x),
        );

        // 1. je variant ar incoming-e nai, segulo remove
        const removeIds = existing
          .filter((e) => !incomingIds.has(e.id))
          .map((e) => e.id);

        if (removeIds.length > 0) {
          await tx.cartItem.deleteMany({
            where: { variantId: { in: removeIds } },
          });
          // inventory log er history rakhte variant_id null kore dao
          await tx.inventoryLogs.updateMany({
            where: { variant_id: { in: removeIds } },
            data: { variant_id: null },
          });
          await tx.productVariants.deleteMany({
            where: { id: { in: removeIds } },
          });
        }

        // 2. update ba create
        let totalVariantStock = 0;
        for (const v of variants) {
          const vid = (v as { id?: string }).id;
          const data = {
            attributes: v.attributes as unknown as Prisma.InputJsonValue,
            stock: v.stock,
            sku: v.sku,
            price: v.price,
            images: v.images ?? [],
          };
          if (vid && existing.some((e) => e.id === vid)) {
            await tx.productVariants.update({ where: { id: vid }, data });
          } else {
            await tx.productVariants.create({
              data: { product_id: id, ...data },
            });
          }
          totalVariantStock += v.stock;
        }

        // 3. quantity
        if (variants.length > 0) {
          await tx.products.update({
            where: { id },
            data: { quantity: totalVariantStock },
          });
        } else if (dto.quantity !== undefined) {
          await tx.products.update({
            where: { id },
            data: { quantity: Number(dto.quantity) },
          });
        }
      }

      return updated;
    });

    await this.auditLogger.log("UPDATE", "PRODUCT", id, adminId || "SYSTEM", {
      action: "PRODUCT_UPDATED",
      productName: product.name,
      slug: updatedProduct?.slug || product.slug,
      variantDiffs:
        recordedVariantDiffs.length > 0 ? recordedVariantDiffs : undefined,
      previousData: {
        name: product.name,
        sell_price: product.sell_price,
        regular_price: product.regular_price,
        quantity: product.quantity,
        status: product.status,
        sku: product.sku,
      },
      newData: {
        name: updatedProduct?.name ?? cleanData.name ?? product.name,
        sell_price:
          updatedProduct?.sell_price ??
          cleanData.sell_price ??
          product.sell_price,
        regular_price:
          updatedProduct?.regular_price ??
          cleanData.regular_price ??
          product.regular_price,
        quantity: updatedProduct?.quantity ?? dto.quantity ?? product.quantity,
        status: updatedProduct?.status ?? cleanData.status ?? product.status,
        sku: updatedProduct?.sku ?? sku ?? product.sku,
      },
      changes: dto,
    });
    // cashing clear
    await this.clearProductsCache();

    return {
      success: true,
      message: "Product updated successfully!",
      data: updatedProduct,
    };
  }
}
