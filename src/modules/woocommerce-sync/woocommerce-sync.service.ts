import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { ProductStatus, StatusType, Prisma } from "@prisma/client";
import { StartSyncDto } from "./dto/start-sync.dto";
import axios, { AxiosInstance } from "axios";
import * as path from "path";
import * as fs from "fs";
import sharp from "sharp";

export interface WooCommerceSyncStatus {
  status: "IDLE" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  currentStep: string;
  totalCategories: number;
  syncedCategories: number;
  totalProducts: number;
  syncedProducts: number;
  downloadedImages: number;
  skippedImages: number;
  failedImages: number;
  errors: string[];
  logs: string[];
  startedAt: string | null;
  finishedAt: string | null;
}

@Injectable()
export class WooCommerceSyncService {
  private readonly logger = new Logger(WooCommerceSyncService.name);

  private syncStatus: WooCommerceSyncStatus = {
    status: "IDLE",
    currentStep: "Ready to start",
    totalCategories: 0,
    syncedCategories: 0,
    totalProducts: 0,
    syncedProducts: 0,
    downloadedImages: 0,
    skippedImages: 0,
    failedImages: 0,
    errors: [],
    logs: [],
    startedAt: null,
    finishedAt: null,
  };

  private isCancelled = false;

  constructor(private readonly prisma: PrismaService) {}

  getStatus(): WooCommerceSyncStatus {
    return { ...this.syncStatus };
  }

  cancelSync(): { message: string } {
    if (this.syncStatus.status === "RUNNING") {
      this.isCancelled = true;
      this.syncStatus.status = "CANCELLED";
      this.addLog("🛑 Migration cancellation requested by user.");
      return { message: "Sync cancellation requested." };
    }
    return { message: "Sync is not currently running." };
  }

  startSync(dto: StartSyncDto): { message: string; running: boolean } {
    if (this.syncStatus.status === "RUNNING") {
      return {
        message: "A migration job is already running in background.",
        running: true,
      };
    }

    this.isCancelled = false;
    this.syncStatus = {
      status: "RUNNING",
      currentStep: "Initializing connection...",
      totalCategories: 0,
      syncedCategories: 0,
      totalProducts: 0,
      syncedProducts: 0,
      downloadedImages: 0,
      skippedImages: 0,
      failedImages: 0,
      errors: [],
      logs: [],
      startedAt: new Date().toISOString(),
      finishedAt: null,
    };

    this.addLog(`🚀 Migration process started for: ${dto.siteUrl}`);

    // Run asynchronously in background so client request returns immediately
    this.runMigration(dto).catch((err) => {
      this.logger.error(`Migration unhandled error: ${err.message}`, err.stack);
      this.syncStatus.status = "FAILED";
      this.syncStatus.errors.push(err.message);
      this.syncStatus.finishedAt = new Date().toISOString();
      this.addLog(`❌ Fatal error: ${err.message}`);
    });

    return {
      message: "WooCommerce migration started successfully in background.",
      running: true,
    };
  }

  private addLog(message: string) {
    const timestamp = new Date().toLocaleTimeString();
    const entry = `[${timestamp}] ${message}`;
    this.logger.log(entry);
    this.syncStatus.logs.push(entry);
    if (this.syncStatus.logs.length > 200) {
      this.syncStatus.logs.shift();
    }
  }

  private createClient(dto: StartSyncDto): AxiosInstance {
    let baseUrl = dto.siteUrl.trim();
    if (baseUrl.endsWith("/")) {
      baseUrl = baseUrl.slice(0, -1);
    }
    return axios.create({
      baseURL: `${baseUrl}/wp-json/wc/v3`,
      params: {
        consumer_key: dto.consumerKey.trim(),
        consumer_secret: dto.consumerSecret.trim(),
      },
      timeout: 30000,
    });
  }

  private async runMigration(dto: StartSyncDto): Promise<void> {
    const client = this.createClient(dto);
    const shouldDownloadImages = dto.downloadImages !== false;

    // Ensure uploads directories exist
    const productsUploadDir = path.join(
      process.cwd(),
      "public",
      "uploads",
      "products",
    );
    const categoriesUploadDir = path.join(
      process.cwd(),
      "public",
      "uploads",
      "categories",
    );
    fs.mkdirSync(productsUploadDir, { recursive: true });
    fs.mkdirSync(categoriesUploadDir, { recursive: true });

    // Step 1: Migrate Categories
    this.syncStatus.currentStep = "Fetching categories from WooCommerce...";
    this.addLog("📂 Step 1: Fetching all categories from WooCommerce...");

    const wcIdToPrismaId = new Map<number, string>();
    await this.syncCategories(
      client,
      categoriesUploadDir,
      shouldDownloadImages,
      wcIdToPrismaId,
    );

    if (this.isCancelled) {
      this.syncStatus.status = "CANCELLED";
      this.syncStatus.finishedAt = new Date().toISOString();
      return;
    }

    // Step 2: Migrate Products
    this.syncStatus.currentStep = "Fetching products from WooCommerce...";
    this.addLog("📦 Step 2: Starting product migration...");

    await this.syncProducts(
      client,
      productsUploadDir,
      shouldDownloadImages,
      wcIdToPrismaId,
      dto.batchSize || 50,
    );

    if (this.isCancelled) {
      this.syncStatus.status = "CANCELLED";
    } else {
      this.syncStatus.status = "COMPLETED";
      this.syncStatus.currentStep = "Completed successfully!";
      this.addLog(
        `🎉 All done! Categories: ${this.syncStatus.syncedCategories}/${this.syncStatus.totalCategories}, Products: ${this.syncStatus.syncedProducts}/${this.syncStatus.totalProducts}, Images: ${this.syncStatus.downloadedImages}`,
      );
    }
    this.syncStatus.finishedAt = new Date().toISOString();
  }

  private async syncCategories(
    client: AxiosInstance,
    uploadDir: string,
    downloadImages: boolean,
    wcIdToPrismaId: Map<number, string>,
  ): Promise<void> {
    try {
      let page = 1;
      const allWcCategories: any[] = [];

      while (true) {
        if (this.isCancelled) return;
        const res = await client.get("/products/categories", {
          params: { per_page: 100, page },
        });
        const data = res.data;
        if (!Array.isArray(data) || data.length === 0) break;
        allWcCategories.push(...data);
        const totalPages = parseInt(res.headers["x-wp-totalpages"] || "1", 10);
        if (page >= totalPages) break;
        page++;
      }

      // Filter only active categories (skip dummy/test categories with 0 products and no children)
      const activeCategories = allWcCategories.filter((c) => {
        const isDummy =
          c.slug === "test" ||
          c.slug === "style" ||
          (c.name || "").toLowerCase() === "test";
        const hasChildren = allWcCategories.some((other) => other.parent === c.id);
        const hasProducts = (c.count || 0) > 0;
        return !isDummy && (hasProducts || hasChildren);
      });

      this.syncStatus.totalCategories = activeCategories.length;
      this.addLog(
        `Found ${activeCategories.length} active categories on WooCommerce (skipped ${allWcCategories.length - activeCategories.length} empty/dummy categories).`,
      );

      // Sort categories by hierarchical depth (parents first, then sub, then child)
      const getCategoryDepth = (cat: any, map: Map<number, any>): number => {
        let depth = 1;
        let curr = cat;
        while (curr && curr.parent && curr.parent !== 0) {
          depth++;
          curr = map.get(curr.parent);
        }
        return depth;
      };

      const wcCatMap = new Map<number, any>(
        activeCategories.map((c) => [c.id, c]),
      );
      const sortedCategories = [...activeCategories].sort(
        (a, b) =>
          getCategoryDepth(a, wcCatMap) - getCategoryDepth(b, wcCatMap),
      );

      for (const cat of sortedCategories) {
        if (this.isCancelled) return;
        const parentPrismaId =
          cat.parent && cat.parent !== 0
            ? wcIdToPrismaId.get(cat.parent) || null
            : null;
        const prismaId = await this.upsertCategory(
          cat,
          parentPrismaId,
          uploadDir,
          downloadImages,
        );
        wcIdToPrismaId.set(cat.id, prismaId);
        this.syncStatus.syncedCategories++;
      }

      this.addLog(
        `✅ Successfully synced ${this.syncStatus.syncedCategories} categories!`,
      );
    } catch (err: any) {
      this.addLog(`⚠️ Category sync error: ${err.message}`);
      this.syncStatus.errors.push(`Category sync error: ${err.message}`);
    }
  }

  private async upsertCategory(
    cat: any,
    parentPrismaId: string | null,
    uploadDir: string,
    downloadImages: boolean,
  ): Promise<string> {
    let imageUrl: string | null = null;
    if (cat.image?.src) {
      if (downloadImages) {
        imageUrl = await this.saveImageFile(
          cat.image.src,
          uploadDir,
          "categories",
          `cat-${cat.id}`,
        );
      } else {
        imageUrl = cat.image.src;
      }
    }

    const cleanSlug = (cat.slug || cat.name)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const existing = await this.prisma.categories.findFirst({
      where: { slug: cleanSlug },
    });

    const cleanName = (cat.name || "")
      .replace(/&amp;/g, "&")
      .replace(/&#038;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&nbsp;/g, " ")
      .trim();

    if (existing) {
      await this.prisma.categories.update({
        where: { id: existing.id },
        data: {
          name: cleanName,
          parent_id: parentPrismaId ?? existing.parent_id,
          description: cat.description || existing.description,
          image_url: imageUrl || existing.image_url,
          priority: cat.menu_order || existing.priority,
        },
      });
      return existing.id;
    }

    const created = await this.prisma.categories.create({
      data: {
        name: cleanName,
        slug: cleanSlug,
        parent_id: parentPrismaId,
        description: cat.description || null,
        image_url: imageUrl,
        priority: cat.menu_order || 0,
        status: StatusType.active,
      },
    });
    return created.id;
  }

  private async syncProducts(
    client: AxiosInstance,
    uploadDir: string,
    downloadImages: boolean,
    wcIdToPrismaId: Map<number, string>,
    batchSize: number,
  ): Promise<void> {
    try {
      // First, get total count
      const headRes = await client.get("/products", {
        params: { per_page: 1 },
      });
      const totalProducts = parseInt(headRes.headers["x-wp-total"] || "0", 10);
      this.syncStatus.totalProducts = totalProducts;
      this.addLog(`Found ${totalProducts} total products to migrate.`);

      // Ensure at least one default fallback category exists in case product has no category
      let defaultCategory = await this.prisma.categories.findFirst();
      if (!defaultCategory) {
        defaultCategory = await this.prisma.categories.create({
          data: {
            name: "General",
            slug: "general",
            status: StatusType.active,
          },
        });
      }

      const totalPages = Math.ceil(totalProducts / batchSize) || 1;

      for (let page = 1; page <= totalPages; page++) {
        if (this.isCancelled) return;

        this.syncStatus.currentStep = `Fetching product batch ${page} of ${totalPages}...`;
        this.addLog(
          `📥 Fetching products batch ${page}/${totalPages} (${batchSize} items)...`,
        );

        const res = await client.get("/products", {
          params: { per_page: batchSize, page },
        });

        const products: any[] = res.data;
        if (!Array.isArray(products) || products.length === 0) break;

        for (const p of products) {
          if (this.isCancelled) return;
          await this.syncSingleProduct(
            client,
            p,
            uploadDir,
            downloadImages,
            wcIdToPrismaId,
            defaultCategory.id,
          );
          this.syncStatus.syncedProducts++;
        }
      }
    } catch (err: any) {
      this.addLog(`⚠️ Product migration error: ${err.message}`);
      this.syncStatus.errors.push(`Product migration error: ${err.message}`);
    }
  }

  private async syncSingleProduct(
    client: AxiosInstance,
    p: any,
    uploadDir: string,
    downloadImages: boolean,
    wcIdToPrismaId: Map<number, string>,
    fallbackCategoryId: string,
  ): Promise<void> {
    try {
      // 1. Determine Category ID (prioritize real categories over "Uncategorized")
      let categoryId = fallbackCategoryId;
      if (Array.isArray(p.categories) && p.categories.length > 0) {
        const validCats = p.categories.filter(
          (c: any) =>
            c.slug !== "uncategorized" &&
            c.id !== 15 &&
            (c.name || "").toLowerCase() !== "uncategorized",
        );
        const targetList = validCats.length > 0 ? validCats : p.categories;
        // Prefer child category if available (deepest)
        for (let i = targetList.length - 1; i >= 0; i--) {
          const wcCatId = targetList[i].id;
          if (wcIdToPrismaId.has(wcCatId)) {
            categoryId = wcIdToPrismaId.get(wcCatId)!;
            break;
          }
        }
      }

      // 2. Download and prepare Images
      const productImages: Array<{
        url: string;
        title: string;
        alt_text: string;
        caption: string;
      }> = [];

      if (Array.isArray(p.images)) {
        for (let i = 0; i < p.images.length; i++) {
          const img = p.images[i];
          if (!img?.src) continue;

          let finalUrl = img.src;
          if (downloadImages) {
            const localPath = await this.saveImageFile(
              img.src,
              uploadDir,
              "products",
              `p-${p.id}-${i}`,
            );
            if (localPath) finalUrl = localPath;
          }

          productImages.push({
            url: finalUrl,
            title: img.name || p.name || "",
            alt_text: img.alt || p.name || "",
            caption: "",
          });
        }
      }

      // 3. Prepare Prices & Quantities
      const regularPrice = parseFloat(p.regular_price || p.price || "0") || 0;
      const sellPrice =
        parseFloat(p.sale_price || p.price || p.regular_price || "0") || 0;
      const quantity =
        p.manage_stock &&
        p.stock_quantity !== null &&
        p.stock_quantity !== undefined
          ? Math.max(0, parseInt(p.stock_quantity, 10))
          : 100;

      // 4. Clean Unique Slug
      let cleanSlug = (p.slug || p.name || `product-${p.id}`)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
        .slice(0, 200);

      if (!cleanSlug) cleanSlug = `product-${p.id}`;

      // 5. SKU (respect PostgreSQL 100 char limit)
      let baseSku = p.sku?.trim();
      if (!baseSku) {
        baseSku = `WP-${p.id}`;
      } else if (baseSku.length > 90) {
        baseSku = `${baseSku.slice(0, 80)}-${p.id}`;
      }

      // 6. Check existing product by slug or sku
      const existingProduct = await this.prisma.products.findFirst({
        where: {
          OR: [
            { slug: cleanSlug },
            { slug: `${cleanSlug}-${p.id}` },
            { sku: baseSku },
            { sku: p.sku?.trim() },
            { sku: `WP-${p.id}` },
          ],
        },
      });

      const productName = (p.name || "Untitled Product").slice(0, 240);
      const description =
        p.description ||
        p.short_description ||
        p.name ||
        "No description provided.";
      const shortDescription = p.short_description
        ? p.short_description
            .replace(/<[^>]*>/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&nbsp;/g, " ")
            .replace(/&#39;/g, "'")
            .replace(/&quot;/g, '"')
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 500)
        : null;
      const productStatus =
        p.status === "publish" ? ProductStatus.PUBLISHED : ProductStatus.DRAFT;

      let savedProduct: any;

      if (existingProduct) {
        savedProduct = await this.prisma.products.update({
          where: { id: existingProduct.id },
          data: {
            name: productName,
            category_id: categoryId,
            description: description,
            short_description: shortDescription,
            regular_price: new Prisma.Decimal(regularPrice),
            sell_price: new Prisma.Decimal(sellPrice),
            quantity: quantity,
            images:
              productImages.length > 0
                ? (productImages as any)
                : existingProduct.images,
            status: productStatus,
            meta_title: productName.slice(0, 70),
            meta_description: (shortDescription || productName)
              .replace(/<[^>]*>?/gm, "")
              .slice(0, 160),
            is_variant_mandatory:
              p.type === "variable" ||
              (Array.isArray(p.variations) && p.variations.length > 0)
                ? true
                : existingProduct.is_variant_mandatory,
          },
        });
      } else {
        // Ensure slug is truly unique if conflict with another record
        const slugConflict = await this.prisma.products.findFirst({
          where: { slug: cleanSlug },
        });
        if (slugConflict) {
          cleanSlug = `${cleanSlug.slice(0, 180)}-${p.id}`;
        }

        // Ensure sku is unique
        let finalSku = baseSku;
        const skuConflict = await this.prisma.products.findFirst({
          where: { sku: finalSku },
        });
        if (skuConflict) {
          finalSku = `${baseSku.slice(0, 80)}-${p.id}`;
        }

        savedProduct = await this.prisma.products.create({
          data: {
            name: productName,
            slug: cleanSlug,
            category_id: categoryId,
            description: description,
            short_description: shortDescription,
            regular_price: new Prisma.Decimal(regularPrice),
            sell_price: new Prisma.Decimal(sellPrice),
            cost_price: new Prisma.Decimal(0),
            quantity: quantity,
            sku: finalSku,
            status: productStatus,
            images: productImages as any,
            priority: 100,
            meta_title: productName.slice(0, 70),
            meta_description: (shortDescription || productName)
              .replace(/<[^>]*>?/gm, "")
              .slice(0, 160),
            is_variant_mandatory:
              p.type === "variable" ||
              (Array.isArray(p.variations) && p.variations.length > 0),
          },
        });
      }

      // Sync multiple categories into product_categories bridge table
      const allWcCatIds: string[] = [];
      if (Array.isArray(p.categories)) {
        for (const c of p.categories) {
          if (wcIdToPrismaId.has(c.id)) {
            allWcCatIds.push(wcIdToPrismaId.get(c.id)!);
          }
        }
      }
      if (categoryId && !allWcCatIds.includes(categoryId)) {
        allWcCatIds.push(categoryId);
      }

      if (allWcCatIds.length > 0) {
        await this.prisma.productCategories.deleteMany({
          where: { product_id: savedProduct.id },
        });
        await this.prisma.productCategories.createMany({
          data: allWcCatIds.map((cId, idx) => ({
            product_id: savedProduct.id,
            category_id: cId,
            position: idx + 1,
          })),
          skipDuplicates: true,
        });
      }

      // 7. If variable product, fetch and insert variations
      const isVariable =
        p.type === "variable" ||
        (Array.isArray(p.variations) && p.variations.length > 0);
      if (isVariable) {
        await this.syncProductVariations(
          client,
          savedProduct.id,
          p.id,
          productName,
          uploadDir,
          downloadImages,
        );
      }

      this.addLog(
        `✓ [${this.syncStatus.syncedProducts + 1}/${this.syncStatus.totalProducts}] ${productName} (Images: ${productImages.length})`,
      );
    } catch (err: any) {
      this.addLog(`⚠️ Error saving product "${p.name}": ${err.message}`);
      this.syncStatus.errors.push(`Product "${p.name}" error: ${err.message}`);
    }
  }

  private async syncProductVariations(
    client: AxiosInstance,
    prismaProductId: string,
    wcProductId: number,
    productName: string,
    uploadDir: string,
    downloadImages: boolean,
  ): Promise<number> {
    try {
      let page = 1;
      const allVariations: any[] = [];

      while (true) {
        const res = await client.get(`/products/${wcProductId}/variations`, {
          params: { per_page: 100, page },
        });
        const variations: any[] = res.data;
        if (!Array.isArray(variations) || variations.length === 0) break;
        allVariations.push(...variations);
        const totalPages = parseInt(res.headers["x-wp-totalpages"] || "1", 10);
        if (page >= totalPages) break;
        page++;
      }

      if (allVariations.length === 0) return 0;

      let minPrice: number | null = null;
      let minRegularPrice: number | null = null;
      let totalStock = 0;
      let syncedCount = 0;

      for (const v of allVariations) {
        // Safe SKU: PostgreSQL sku varchar(100) limit
        let varSku = v.sku?.trim();
        if (!varSku) {
          varSku = `VAR-${wcProductId}-${v.id}`;
        } else if (varSku.length > 90) {
          varSku = `${varSku.slice(0, 80)}-${v.id}`;
        }

        const regPrice = parseFloat(v.regular_price || v.price || "0") || 0;
        const varPrice =
          parseFloat(v.sale_price || v.price || v.regular_price || "0") || 0;
        const varStock =
          v.manage_stock &&
          v.stock_quantity !== null &&
          v.stock_quantity !== undefined
            ? Math.max(0, parseInt(v.stock_quantity, 10))
            : 50;

        totalStock += varStock;
        if (varPrice > 0 && (minPrice === null || varPrice < minPrice)) {
          minPrice = varPrice;
        }
        if (
          regPrice > 0 &&
          (minRegularPrice === null || regPrice < minRegularPrice)
        ) {
          minRegularPrice = regPrice;
        }

        // Format Attributes correctly for Admin & Storefront
        const attributesJson = Array.isArray(v.attributes)
          ? v.attributes.map((a: any) => {
              const rawName = (a.name || "Option")
                .replace(/&amp;/g, "&")
                .replace(/&nbsp;/g, " ")
                .replace(/&#39;/g, "'")
                .replace(/&quot;/g, '"')
                .trim();
              const rawOption = (a.option || "")
                .replace(/&amp;/g, "&")
                .replace(/&nbsp;/g, " ")
                .replace(/&#39;/g, "'")
                .replace(/&quot;/g, '"')
                .trim();
              const lowerName = rawName.toLowerCase();
              const isColor =
                lowerName.includes("color") || lowerName.includes("colour");
              const isSize = lowerName.includes("size");
              const label = isColor ? "Color" : isSize ? "Size" : rawName;
              return {
                type: isColor ? "color" : "text",
                label: label,
                value: rawOption,
              };
            })
          : [];

        // Variation image download or preserve
        let varImages: string[] = [];
        if (v.image?.src) {
          if (downloadImages) {
            const localImg = await this.saveImageFile(
              v.image.src,
              uploadDir,
              "products",
              `var-${wcProductId}-${v.id}`,
            );
            if (localImg) varImages = [localImg];
          } else {
            varImages = [v.image.src];
          }
        }

        // Check existing variant by SKU or product_id + matching SKU
        const existingVar = await this.prisma.productVariants.findFirst({
          where: {
            OR: [{ sku: varSku }, { product_id: prismaProductId, sku: varSku }],
          },
        });

        if (existingVar) {
          await this.prisma.productVariants.update({
            where: { id: existingVar.id },
            data: {
              product_id: prismaProductId,
              price: new Prisma.Decimal(varPrice),
              stock: varStock,
              attributes: attributesJson as any,
              images: varImages.length > 0 ? varImages : existingVar.images,
            },
          });
        } else {
          // If sku conflict with another product, append random suffix
          const skuConflict = await this.prisma.productVariants.findFirst({
            where: { sku: varSku },
          });
          if (skuConflict) {
            varSku = `${varSku.slice(0, 80)}-${Math.floor(1000 + Math.random() * 9000)}`;
          }

          await this.prisma.productVariants.create({
            data: {
              product_id: prismaProductId,
              sku: varSku,
              price: new Prisma.Decimal(varPrice),
              stock: varStock,
              attributes: attributesJson as any,
              images: varImages,
            },
          });
        }
        syncedCount++;
      }

      // Mark parent product is_variant_mandatory = true and update prices if needed
      const parentUpdateData: any = {
        is_variant_mandatory: true,
      };
      if (minPrice !== null && minPrice > 0) {
        parentUpdateData.sell_price = new Prisma.Decimal(minPrice);
      }
      if (minRegularPrice !== null && minRegularPrice > 0) {
        parentUpdateData.regular_price = new Prisma.Decimal(minRegularPrice);
      }
      if (totalStock > 0) {
        parentUpdateData.quantity = totalStock;
      }

      await this.prisma.products.update({
        where: { id: prismaProductId },
        data: parentUpdateData,
      });

      this.addLog(
        `   ↳ 🧬 Synced ${syncedCount} variations for "${productName.slice(0, 35)}"`,
      );
      return syncedCount;
    } catch (err: any) {
      this.logger.warn(
        `Could not sync variations for WP product ${wcProductId}: ${err.message}`,
      );
      this.addLog(
        `⚠️ Variation error for "${productName.slice(0, 30)}": ${err.message}`,
      );
      this.syncStatus.errors.push(
        `Variation error for "${productName}": ${err.message}`,
      );
      return 0;
    }
  }

  private async saveImageFile(
    sourceUrl: string,
    destDir: string,
    subFolder: string,
    prefix: string,
  ): Promise<string | null> {
    try {
      // 1. Generate clean filename
      const parsed = new URL(sourceUrl);
      const baseName = path.basename(parsed.pathname) || "image.webp";
      const cleanBase = baseName
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .replace(/\.(jpeg|jpg|png|gif|webp)$/i, "");
      const filename = `${prefix}-${cleanBase}.webp`;
      const filePath = path.join(destDir, filename);

      // Check if file already downloaded on VPS (Idempotency / caching)
      if (fs.existsSync(filePath)) {
        this.syncStatus.skippedImages++;
        return `/uploads/${subFolder}/${filename}`;
      }

      // Download binary data
      const response = await axios.get(sourceUrl, {
        responseType: "arraybuffer",
        timeout: 20000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36",
        },
      });

      const buffer = Buffer.from(response.data);

      // Resize and convert to WebP using sharp for optimal storage & performance
      await sharp(buffer)
        .resize(1600, 1600, {
          fit: "inside",
          withoutEnlargement: true,
        })
        .toFormat("webp")
        .webp({ quality: 85 })
        .toFile(filePath);

      this.syncStatus.downloadedImages++;
      return `/uploads/${subFolder}/${filename}`;
    } catch (err: any) {
      this.syncStatus.failedImages++;
      this.logger.warn(`Failed to download image ${sourceUrl}: ${err.message}`);
      // Fallback: return original URL so product still has an image reference
      return sourceUrl;
    }
  }

  async cleanExistingDescriptions(): Promise<{
    message: string;
    cleanedCount: number;
  }> {
    this.addLog(
      "🧹 Cleaning HTML tags and special entities from products and categories...",
    );

    // 1. Clean categories
    const categories = await this.prisma.categories.findMany({
      where: { name: { contains: "&amp;" } },
      select: { id: true, name: true },
    });
    for (const cat of categories) {
      await this.prisma.categories.update({
        where: { id: cat.id },
        data: { name: cat.name.replace(/&amp;/g, "&") },
      });
    }

    // 2. Clean products
    const products = await this.prisma.products.findMany({
      select: { id: true, short_description: true, name: true },
    });

    let cleanedCount = 0;
    for (const p of products) {
      let isChanged = false;
      let newShortDesc = p.short_description;
      let newName = p.name;

      if (p.short_description) {
        const cleaned = p.short_description
          .replace(/<[^>]*>/g, " ")
          .replace(/&amp;/g, "&")
          .replace(/&nbsp;/g, " ")
          .replace(/&#39;/g, "'")
          .replace(/&quot;/g, '"')
          .replace(/\s+/g, " ")
          .trim();
        if (cleaned !== p.short_description) {
          newShortDesc = cleaned;
          isChanged = true;
        }
      }

      if (p.name && p.name.includes("&amp;")) {
        newName = p.name.replace(/&amp;/g, "&");
        isChanged = true;
      }

      if (isChanged) {
        await this.prisma.products.update({
          where: { id: p.id },
          data: {
            short_description: newShortDesc,
            name: newName,
          },
        });
        cleanedCount++;
      }
    }

    // 3. Ensure all products that have variants in product_variants have is_variant_mandatory = true
    try {
      await this.prisma.$executeRawUnsafe(`
        UPDATE products 
        SET is_variant_mandatory = true 
        WHERE id IN (SELECT DISTINCT product_id FROM product_variants)
      `);
      this.addLog(
        "✅ Updated is_variant_mandatory for all products with existing variants.",
      );
    } catch (err: any) {
      this.logger.warn(`Could not update is_variant_mandatory: ${err.message}`);
    }

    this.addLog(
      `✅ Successfully cleaned ${cleanedCount} products and ${categories.length} categories!`,
    );
    return {
      message: `Cleaned ${cleanedCount} products and ${categories.length} categories successfully!`,
      cleanedCount,
    };
  }

  startVariantsSync(dto: StartSyncDto): { message: string; running: boolean } {
    if (this.syncStatus.status === "RUNNING") {
      return {
        message: "A migration job is already running in background.",
        running: true,
      };
    }

    this.isCancelled = false;
    this.syncStatus = {
      status: "RUNNING",
      currentStep: "Initializing connection for variant sync...",
      totalCategories: 0,
      syncedCategories: 0,
      totalProducts: 0,
      syncedProducts: 0,
      downloadedImages: 0,
      skippedImages: 0,
      failedImages: 0,
      errors: [],
      logs: [],
      startedAt: new Date().toISOString(),
      finishedAt: null,
    };

    this.addLog(`🚀 Variant-only sync started for: ${dto.siteUrl}`);

    this.runVariantsMigration(dto).catch((err) => {
      this.logger.error(
        `Variant sync unhandled error: ${err.message}`,
        err.stack,
      );
      this.syncStatus.status = "FAILED";
      this.syncStatus.errors.push(err.message);
      this.syncStatus.finishedAt = new Date().toISOString();
      this.addLog(`❌ Fatal variant sync error: ${err.message}`);
    });

    return {
      message: "WooCommerce variant sync started successfully in background.",
      running: true,
    };
  }

  private async runVariantsMigration(dto: StartSyncDto): Promise<void> {
    const client = this.createClient(dto);
    const shouldDownloadImages = dto.downloadImages !== false;
    const productsUploadDir = path.join(
      process.cwd(),
      "public",
      "uploads",
      "products",
    );
    fs.mkdirSync(productsUploadDir, { recursive: true });

    this.syncStatus.currentStep =
      "Fetching variable products from WooCommerce...";
    this.addLog("🔍 Fetching all variable products from WooCommerce...");

    // 1. Get total variable products count
    const headRes = await client.get("/products", {
      params: { type: "variable", per_page: 1 },
    });
    const totalVarProducts = parseInt(headRes.headers["x-wp-total"] || "0", 10);
    this.syncStatus.totalProducts = totalVarProducts;
    this.addLog(`Found ${totalVarProducts} variable products on WooCommerce.`);

    const batchSize = dto.batchSize || 50;
    const totalPages = Math.ceil(totalVarProducts / batchSize) || 1;
    let totalVariationsSynced = 0;

    for (let page = 1; page <= totalPages; page++) {
      if (this.isCancelled) break;

      this.syncStatus.currentStep = `Fetching variable products batch ${page} of ${totalPages}...`;
      this.addLog(
        `📥 Fetching variable products batch ${page}/${totalPages}...`,
      );

      const res = await client.get("/products", {
        params: { type: "variable", per_page: batchSize, page },
      });
      const variableProducts: any[] = res.data;
      if (!Array.isArray(variableProducts) || variableProducts.length === 0)
        break;

      for (const p of variableProducts) {
        if (this.isCancelled) break;

        try {
          // Clean Unique Slug & Base SKU (respect PostgreSQL column length limits)
          let cleanSlug = (p.slug || p.name || `product-${p.id}`)
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "")
            .slice(0, 200);
          if (!cleanSlug) cleanSlug = `product-${p.id}`;

          let baseSku = p.sku?.trim();
          if (!baseSku) {
            baseSku = `WP-${p.id}`;
          } else if (baseSku.length > 90) {
            baseSku = `${baseSku.slice(0, 80)}-${p.id}`;
          }

          let localProduct = await this.prisma.products.findFirst({
            where: {
              OR: [
                { slug: cleanSlug },
                { slug: `${cleanSlug}-${p.id}` },
                { sku: baseSku },
                { sku: p.sku?.trim() },
                { sku: `WP-${p.id}` },
                { name: { equals: p.name, mode: "insensitive" } },
              ],
            },
          });

          // If product doesn't exist, create it minimally so variants can attach
          if (!localProduct) {
            let cat = await this.prisma.categories.findFirst();
            if (!cat) {
              cat = await this.prisma.categories.create({
                data: {
                  name: "General",
                  slug: "general",
                  status: StatusType.active,
                },
              });
            }

            const productName = (p.name || `Product ${p.id}`).slice(0, 240);
            const shortDesc = p.short_description
              ? p.short_description
                  .replace(/<[^>]*>/g, " ")
                  .replace(/\s+/g, " ")
                  .trim()
                  .slice(0, 500)
              : null;

            // Ensure slug is unique
            let finalSlug = cleanSlug;
            const slugExists = await this.prisma.products.findFirst({
              where: { slug: finalSlug },
            });
            if (slugExists) {
              finalSlug = `${cleanSlug.slice(0, 180)}-${p.id}`;
            }

            // Ensure sku is unique
            let finalSku = baseSku;
            const skuExists = await this.prisma.products.findFirst({
              where: { sku: finalSku },
            });
            if (skuExists) {
              finalSku = `${baseSku.slice(0, 80)}-${p.id}`;
            }

            localProduct = await this.prisma.products.create({
              data: {
                name: productName,
                slug: finalSlug,
                sku: finalSku,
                category_id: cat.id,
                description:
                  p.description || p.short_description || p.name || "",
                short_description: shortDesc,
                regular_price: new Prisma.Decimal(
                  parseFloat(p.regular_price || p.price || "0") || 0,
                ),
                sell_price: new Prisma.Decimal(
                  parseFloat(p.sale_price || p.price || "0") || 0,
                ),
                status: ProductStatus.PUBLISHED,
                is_variant_mandatory: true,
                meta_title: productName.slice(0, 70),
                meta_description: (shortDesc || productName)
                  .replace(/<[^>]*>?/gm, "")
                  .slice(0, 160),
              },
            });
          }

          const count = await this.syncProductVariations(
            client,
            localProduct.id,
            p.id,
            p.name || "Product",
            productsUploadDir,
            shouldDownloadImages,
          );
          totalVariationsSynced += count;
          this.syncStatus.syncedProducts++;
        } catch (err: any) {
          this.addLog(
            `⚠️ Skipping variable product "${(p.name || "").slice(0, 30)}": ${err.message}`,
          );
          this.syncStatus.errors.push(
            `Product "${p.name}" error: ${err.message}`,
          );
        }
      }
    }

    if (this.isCancelled) {
      this.syncStatus.status = "CANCELLED";
    } else {
      this.syncStatus.status = "COMPLETED";
      this.syncStatus.currentStep = "Variant sync completed successfully!";
      this.addLog(
        `🎉 All done! Processed ${this.syncStatus.syncedProducts} variable products, synced ${totalVariationsSynced} total variations!`,
      );
    }
    this.syncStatus.finishedAt = new Date().toISOString();
  }
}
