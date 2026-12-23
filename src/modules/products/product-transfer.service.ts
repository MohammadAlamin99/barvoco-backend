import { Injectable, BadRequestException } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import * as XLSX from "xlsx";
import { Prisma, ProductStatus, ShippingType } from "@prisma/client";

@Injectable()
export class ProductTransferService {
  constructor(private prisma: PrismaService) {}

  // 🚀 EXPORT: Exports every single column field including variants JSON
  async exportProductsToExcel(): Promise<Buffer> {
    const products = await this.prisma.products.findMany({
      include: {
        category: true,
        product_categories: { include: { category: true } },
        brand: true,
        variants: true,
      },
      orderBy: { created_at: "desc" },
    });

    const data = products.map((p) => ({
      name: p.name,
      slug: p.slug,
      sku: p.sku || "",
      barcode: p.barcode || "",
      category_name:
        p.product_categories && p.product_categories.length > 0
          ? p.product_categories.map((pc) => pc.category.name).join(", ")
          : p.category?.name || "",
      brand_name: p.brand?.name || "",
      unit_name: p.unit_name,
      short_description: p.short_description || "",
      description: p.description || "",
      sell_price: Number(p.sell_price),
      regular_price: Number(p.regular_price),
      cost_price: Number(p.cost_price),
      quantity: p.quantity,
      priority: p.priority,
      warranty: p.warranty || "",
      status: p.status,
      is_variant_mandatory: p.is_variant_mandatory,
      shipping_type: p.shipping_type,
      shipping_config: p.shipping_config
        ? JSON.stringify(p.shipping_config)
        : "",
      specifications: p.specifications ? JSON.stringify(p.specifications) : "",
      faqs: p.faqs ? JSON.stringify(p.faqs) : "",
      video_urls: p.video_urls ? JSON.stringify(p.video_urls) : "",
      variants:
        p.variants && p.variants.length > 0
          ? JSON.stringify(
              p.variants.map((v) => ({
                sku: v.sku,
                price: Number(v.price),
                stock: v.stock,
                attributes: v.attributes,
                images: v.images || [],
              })),
            )
          : "",
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Master Catalog");
    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  }

  // 🚀 IMPORT: Supports automatic category/brand creation & comprehensive variant import
  async importProductsFromExcel(fileBuffer: Buffer) {
    const workbook = XLSX.read(fileBuffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const rawData = XLSX.utils.sheet_to_json<Record<string, any>>(
      workbook.Sheets[sheetName],
    );

    if (!rawData || rawData.length === 0) {
      throw new BadRequestException("The uploaded file is empty.");
    }

    const getColVal = (row: Record<string, any>, ...keys: string[]): any => {
      for (const k of keys) {
        if (
          row[k] !== undefined &&
          row[k] !== null &&
          String(row[k]).trim() !== ""
        ) {
          return row[k];
        }
        const target = k.toLowerCase().replace(/[^a-z0-9]/g, "");
        for (const rowKey of Object.keys(row)) {
          if (rowKey.toLowerCase().replace(/[^a-z0-9]/g, "") === target) {
            if (
              row[rowKey] !== undefined &&
              row[rowKey] !== null &&
              String(row[rowKey]).trim() !== ""
            ) {
              return row[rowKey];
            }
          }
        }
      }
      return undefined;
    };

    const slugify = (text: string): string => {
      if (!text) return `prod-${Date.now().toString(36)}`;
      const clean = text
        .toString()
        .toLowerCase()
        .trim()
        .replace(/\s+/g, "-")
        .replace(/[^\w\u0980-\u09FF-]+/g, "")
        .replace(/--+/g, "-")
        .replace(/^-+|-+$/g, "");
      return clean
        ? clean.substring(0, 100)
        : `prod-${Date.now().toString(36)}`;
    };

    const cleanNumber = (val: any, def = 0): number => {
      if (val === undefined || val === null || val === "") return def;
      const n = Number(String(val).replace(/,/g, "").trim());
      return isNaN(n) ? def : n;
    };

    const parseJsonField = (val: any): Prisma.InputJsonValue => {
      if (!val || String(val).trim() === "") {
        return Prisma.JsonNull as any;
      }
      try {
        return typeof val === "object"
          ? (val as Prisma.InputJsonValue)
          : (JSON.parse(String(val)) as Prisma.InputJsonValue);
      } catch {
        return String(val);
      }
    };

    // Helper to extract variants from multiple formats
    const extractVariantsFromRow = (
      row: Record<string, any>,
      defaultPrice: number,
      prodSlug: string,
    ): Array<{
      sku: string;
      price: number;
      stock: number;
      attributes: Array<{
        label: string;
        value: string;
        type?: string;
        hex?: string;
      }>;
      images: string[];
    }> => {
      const parsedList: Array<{
        sku: string;
        price: number;
        stock: number;
        attributes: Array<{
          label: string;
          value: string;
          type?: string;
          hex?: string;
        }>;
        images: string[];
      }> = [];

      const rawVariants = getColVal(
        row,
        "variants",
        "variant",
        "product_variants",
        "variants_json",
      );

      if (rawVariants) {
        if (typeof rawVariants === "object" && Array.isArray(rawVariants)) {
          rawVariants.forEach((v: any, idx: number) => {
            parsedList.push(normalizeVariant(v, idx, defaultPrice, prodSlug));
          });
        } else if (typeof rawVariants === "string") {
          const trimmed = rawVariants.trim();
          if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
            try {
              const parsed = JSON.parse(trimmed);
              const arr = Array.isArray(parsed) ? parsed : [parsed];
              arr.forEach((v: any, idx: number) => {
                parsedList.push(
                  normalizeVariant(v, idx, defaultPrice, prodSlug),
                );
              });
            } catch {
              parseDelimitedVariants(
                trimmed,
                parsedList,
                defaultPrice,
                prodSlug,
              );
            }
          } else {
            parseDelimitedVariants(trimmed, parsedList, defaultPrice, prodSlug);
          }
        }
      }

      // If no variants extracted yet, check specific column headers (Color, Size, etc.)
      if (parsedList.length === 0) {
        const color = getColVal(row, "color", "colour", "colors");
        const size = getColVal(row, "size", "sizes");
        const opt = getColVal(
          row,
          "variant_option",
          "variant_name",
          "option",
          "attribute",
          "attributes",
        );
        const vSku = getColVal(row, "variant_sku", "v_sku");
        const vPrice = cleanNumber(
          getColVal(row, "variant_price", "v_price"),
          defaultPrice,
        );
        const vStock = Math.floor(
          cleanNumber(
            getColVal(row, "variant_stock", "v_stock", "stock", "quantity"),
            0,
          ),
        );

        // Multiple comma-separated colors or sizes?
        const colorItems = color
          ? String(color)
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        const sizeItems = size
          ? String(size)
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

        if (colorItems.length > 0 && sizeItems.length > 0) {
          let count = 1;
          for (const c of colorItems) {
            for (const s of sizeItems) {
              parsedList.push({
                sku: vSku
                  ? `${vSku}-${count}`
                  : `${prodSlug}-${slugify(c)}-${slugify(s)}`,
                price: vPrice,
                stock: vStock,
                attributes: [
                  { label: "Color", value: c },
                  { label: "Size", value: s },
                ],
                images: [],
              });
              count++;
            }
          }
        } else if (colorItems.length > 1) {
          colorItems.forEach((c, idx) => {
            parsedList.push({
              sku: vSku ? `${vSku}-${idx + 1}` : `${prodSlug}-${slugify(c)}`,
              price: vPrice,
              stock: vStock,
              attributes: [{ label: "Color", value: c }],
              images: [],
            });
          });
        } else if (sizeItems.length > 1) {
          sizeItems.forEach((s, idx) => {
            parsedList.push({
              sku: vSku ? `${vSku}-${idx + 1}` : `${prodSlug}-${slugify(s)}`,
              price: vPrice,
              stock: vStock,
              attributes: [{ label: "Size", value: s }],
              images: [],
            });
          });
        } else if (color || size || opt || vSku) {
          const attrs: Array<{ label: string; value: string }> = [];
          if (color)
            attrs.push({ label: "Color", value: String(color).trim() });
          if (size) attrs.push({ label: "Size", value: String(size).trim() });
          if (opt && !color && !size) {
            if (String(opt).includes(":")) {
              const [k, ...v] = String(opt).split(":");
              attrs.push({ label: k.trim(), value: v.join(":").trim() });
            } else {
              attrs.push({ label: "Option", value: String(opt).trim() });
            }
          }
          if (attrs.length > 0) {
            parsedList.push({
              sku: vSku ? String(vSku).trim() : `${prodSlug}-var-1`,
              price: vPrice,
              stock: vStock,
              attributes: attrs,
              images: [],
            });
          }
        }
      }

      return parsedList;
    };

    const normalizeVariant = (
      v: any,
      idx: number,
      defaultPrice: number,
      prodSlug: string,
    ) => {
      let attrs: Array<{
        label: string;
        value: string;
        type?: string;
        hex?: string;
      }> = [];
      if (Array.isArray(v.attributes)) {
        attrs = v.attributes.map((a: any) => ({
          label: a.label || a.name || "Option",
          value: a.value || a.val || String(a),
          type: a.type || undefined,
          hex: a.hex || undefined,
        }));
      } else if (v.attributes && typeof v.attributes === "object") {
        attrs = Object.entries(v.attributes).map(([label, value]) => ({
          label,
          value: String(value),
        }));
      } else {
        const reserved = new Set([
          "sku",
          "price",
          "stock",
          "images",
          "image",
          "id",
          "uid",
          "variantid",
        ]);
        Object.keys(v).forEach((k) => {
          if (
            !reserved.has(k.toLowerCase()) &&
            v[k] !== undefined &&
            v[k] !== null &&
            String(v[k]).trim() !== ""
          ) {
            attrs.push({ label: k, value: String(v[k]).trim() });
          }
        });
      }

      if (attrs.length === 0) {
        attrs.push({ label: "Variant", value: `Option ${idx + 1}` });
      }

      return {
        sku:
          v.sku && String(v.sku).trim()
            ? String(v.sku).trim()
            : `${prodSlug}-var-${idx + 1}`,
        price: cleanNumber(v.price, defaultPrice),
        stock: Math.floor(cleanNumber(v.stock, 0)),
        attributes: attrs,
        images: Array.isArray(v.images) ? v.images : [],
      };
    };

    const parseDelimitedVariants = (
      text: string,
      targetList: any[],
      defaultPrice: number,
      prodSlug: string,
    ) => {
      const items = text
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      items.forEach((item, idx) => {
        let vPrice = defaultPrice;
        let vStock = 0;
        let vSku = "";
        const attrs: Array<{ label: string; value: string }> = [];

        const parts = item
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        parts.forEach((p) => {
          if (p.includes(":")) {
            const [k, ...v] = p.split(":");
            const key = k.trim().toLowerCase();
            const val = v.join(":").trim();
            if (key === "price" || key === "sell_price")
              vPrice = cleanNumber(val, defaultPrice);
            else if (key === "stock" || key === "qty" || key === "quantity")
              vStock = Math.floor(cleanNumber(val, 0));
            else if (key === "sku") vSku = val;
            else attrs.push({ label: k.trim(), value: val });
          } else {
            attrs.push({ label: "Option", value: p });
          }
        });

        if (attrs.length > 0) {
          targetList.push({
            sku: vSku || `${prodSlug}-var-${idx + 1}`,
            price: vPrice,
            stock: vStock,
            attributes: attrs,
            images: [],
          });
        }
      });
    };

    let successCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < rawData.length; i++) {
      const row = rawData[i];
      const rowNum = i + 2;

      try {
        const rawName = getColVal(
          row,
          "name",
          "product_name",
          "productName",
          "title",
          "product",
        );
        if (!rawName) {
          errors.push(
            `Row ${rowNum}: Product Name column is missing or blank.`,
          );
          failedCount++;
          continue;
        }

        const name = String(rawName).trim();
        const rawSlug = getColVal(row, "slug", "product_slug", "url");
        const baseSlug = rawSlug ? String(rawSlug).trim() : slugify(name);

        const sku = getColVal(row, "sku", "product_sku", "item_code", "code");
        const cleanSku =
          sku && String(sku).trim() !== "" ? String(sku).trim() : null;

        const barcode = getColVal(row, "barcode", "upc", "ean");
        const cleanBarcode =
          barcode && String(barcode).trim() !== ""
            ? String(barcode).trim()
            : null;

        // Resolve Category:
        const catName = getColVal(
          row,
          "category_name",
          "category",
          "categoryName",
          "cat",
        );
        let resolvedCategoryId: string;

        if (catName && String(catName).trim() !== "") {
          const trimmedCatName = String(catName).trim();
          let category = await this.prisma.categories.findFirst({
            where: { name: { equals: trimmedCatName, mode: "insensitive" } },
          });

          if (!category) {
            const newCatSlug =
              slugify(trimmedCatName) || `cat-${Date.now().toString(36)}`;
            const slugTaken = await this.prisma.categories.findUnique({
              where: { slug: newCatSlug },
            });
            category = await this.prisma.categories.create({
              data: {
                name: trimmedCatName,
                slug: slugTaken
                  ? `${newCatSlug}-${Math.random().toString(36).substring(2, 6)}`
                  : newCatSlug,
              },
            });
          }
          resolvedCategoryId = category.id;
        } else {
          let defaultCategory = await this.prisma.categories.findFirst();
          if (!defaultCategory) {
            defaultCategory = await this.prisma.categories.create({
              data: { name: "General", slug: "general" },
            });
          }
          resolvedCategoryId = defaultCategory.id;
        }

        // Resolve Brand:
        const brandName = getColVal(row, "brand_name", "brand", "brandName");
        let resolvedBrandId: string | null = null;
        if (brandName && String(brandName).trim() !== "") {
          const trimmedBrand = String(brandName).trim();
          let brand = await this.prisma.brands.findFirst({
            where: { name: { equals: trimmedBrand, mode: "insensitive" } },
          });
          if (!brand) {
            const newBrandSlug =
              slugify(trimmedBrand) || `brand-${Date.now().toString(36)}`;
            const brandSlugTaken = await this.prisma.brands.findUnique({
              where: { slug: newBrandSlug },
            });
            brand = await this.prisma.brands.create({
              data: {
                name: trimmedBrand,
                slug: brandSlugTaken
                  ? `${newBrandSlug}-${Math.random().toString(36).substring(2, 6)}`
                  : newBrandSlug,
              },
            });
          }
          resolvedBrandId = brand.id;
        }

        // Status:
        const rawStatus = getColVal(row, "status", "state");
        let resolvedStatus: ProductStatus = ProductStatus.DRAFT;
        if (rawStatus) {
          const s = String(rawStatus).trim().toUpperCase();
          if (s === "PUBLISH" || s === "PUBLISHED" || s === "ACTIVE") {
            resolvedStatus = ProductStatus.PUBLISHED;
          } else if (s === "OUT_OF_STOCK" || s === "OUTOFSTOCK") {
            resolvedStatus = ProductStatus.OUT_OF_STOCK;
          } else if (s === "INACTIVE") {
            resolvedStatus = ProductStatus.INACTIVE;
          } else {
            resolvedStatus = ProductStatus.DRAFT;
          }
        }

        // Shipping Type:
        const rawShippingType = getColVal(row, "shipping_type", "shippingType");
        let resolvedShippingType: ShippingType = ShippingType.DEFAULT;
        if (rawShippingType) {
          const st = String(rawShippingType).trim().toUpperCase();
          if (st === "CUSTOM") resolvedShippingType = ShippingType.CUSTOM;
          else if (st === "FREE") resolvedShippingType = ShippingType.FREE;
          else resolvedShippingType = ShippingType.DEFAULT;
        }

        const rawSellPrice = getColVal(
          row,
          "sell_price",
          "sellPrice",
          "price",
          "selling_price",
          "sale_price",
        );
        const rawRegularPrice = getColVal(
          row,
          "regular_price",
          "regularPrice",
          "mrp",
          "original_price",
          "old_price",
        );
        const rawCostPrice = getColVal(
          row,
          "cost_price",
          "costPrice",
          "buying_price",
          "purchase_price",
        );
        const rawQty = getColVal(row, "quantity", "qty", "stock", "count");
        const rawPriority = getColVal(row, "priority", "order", "sort");
        const rawUnit = getColVal(row, "unit_name", "unit", "unitName");
        const rawWarranty = getColVal(row, "warranty");
        const rawShortDesc = getColVal(
          row,
          "short_description",
          "shortDescription",
          "summary",
        );
        const rawDesc = getColVal(row, "description", "desc", "details");
        const rawIsVariant = getColVal(
          row,
          "is_variant_mandatory",
          "isVariantMandatory",
        );

        const productPayload = {
          name,
          sku: cleanSku,
          barcode: cleanBarcode,
          short_description: rawShortDesc ? String(rawShortDesc) : null,
          description: rawDesc ? String(rawDesc) : name,
          sell_price: cleanNumber(rawSellPrice, 0),
          regular_price: cleanNumber(rawRegularPrice, 0),
          cost_price: cleanNumber(rawCostPrice, 0),
          quantity: Math.floor(cleanNumber(rawQty, 0)),
          priority: Math.floor(cleanNumber(rawPriority, 100)),
          warranty: rawWarranty ? String(rawWarranty) : null,
          unit_name: rawUnit ? String(rawUnit) : "Pcs",
          status: resolvedStatus,
          shipping_type: resolvedShippingType,
          is_variant_mandatory:
            String(rawIsVariant).toLowerCase() === "true" ||
            rawIsVariant === true,
          specifications: parseJsonField(getColVal(row, "specifications")),
          faqs: parseJsonField(getColVal(row, "faqs")),
          shipping_config: parseJsonField(getColVal(row, "shipping_config")),
          video_urls: parseJsonField(getColVal(row, "video_urls")),
          brand_id: resolvedBrandId,
          category_id: resolvedCategoryId,
        };

        // Extract any variants from row
        const rowVariants = extractVariantsFromRow(
          row,
          productPayload.sell_price,
          baseSlug,
        );

        // Check if existing product by slug or SKU:
        const existing = await this.prisma.products.findFirst({
          where: {
            OR: [{ slug: baseSlug }, ...(cleanSku ? [{ sku: cleanSku }] : [])],
          },
        });

        let targetProduct: any;

        if (existing) {
          targetProduct = await this.prisma.products.update({
            where: { id: existing.id },
            data: {
              ...productPayload,
              ...(rowVariants.length > 0 ? { is_variant_mandatory: true } : {}),
            },
          });
          successCount++;
        } else {
          let finalSlug = baseSlug;
          const slugConflict = await this.prisma.products.findUnique({
            where: { slug: finalSlug },
          });
          if (slugConflict) {
            finalSlug = `${finalSlug}-${Math.random().toString(36).substring(2, 7)}`;
          }

          targetProduct = await this.prisma.products.create({
            data: {
              ...productPayload,
              slug: finalSlug,
              is_variant_mandatory:
                rowVariants.length > 0
                  ? true
                  : productPayload.is_variant_mandatory,
            },
          });
          successCount++;
        }

        if (targetProduct && resolvedCategoryId) {
          await this.prisma.productCategories.upsert({
            where: {
              product_id_category_id: {
                product_id: targetProduct.id,
                category_id: resolvedCategoryId,
              },
            },
            create: {
              product_id: targetProduct.id,
              category_id: resolvedCategoryId,
              position: 0,
            },
            update: {},
          });
        }

        // 🚀 CREATE / SYNC VARIANTS FOR THIS PRODUCT
        if (targetProduct && rowVariants.length > 0) {
          let totalVariantStock = 0;
          for (let vIdx = 0; vIdx < rowVariants.length; vIdx++) {
            const v = rowVariants[vIdx];
            let vSku =
              v.sku && v.sku.trim()
                ? v.sku.trim()
                : `${targetProduct.sku || targetProduct.slug}-v${vIdx + 1}`;

            // Check if this variant SKU already exists in productVariants
            const existingVar = await this.prisma.productVariants.findFirst({
              where: {
                OR: [
                  { sku: vSku },
                  { product_id: targetProduct.id, sku: vSku },
                ],
              },
            });

            if (existingVar) {
              await this.prisma.productVariants.update({
                where: { id: existingVar.id },
                data: {
                  price: v.price,
                  stock: v.stock,
                  attributes: v.attributes,
                  images: v.images || [],
                },
              });
            } else {
              // Ensure uniqueness if taken by another product
              const taken = await this.prisma.productVariants.findUnique({
                where: { sku: vSku },
              });
              if (taken) {
                vSku = `${vSku}-${Math.random().toString(36).substring(2, 6)}`;
              }

              await this.prisma.productVariants.create({
                data: {
                  product_id: targetProduct.id,
                  sku: vSku,
                  price: v.price,
                  stock: v.stock,
                  attributes: v.attributes,
                  images: v.images || [],
                },
              });
            }

            totalVariantStock += v.stock;
          }

          // If variants provided stock, sync product stock
          if (totalVariantStock > 0) {
            await this.prisma.products.update({
              where: { id: targetProduct.id },
              data: {
                quantity: totalVariantStock,
                is_variant_mandatory: true,
              },
            });
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        errors.push(`Row ${rowNum}: System Exception Error - ${message}`);
        failedCount++;
      }
    }

    return {
      message: successCount > 0 ? "Import completed." : "Import failed.",
      successCount,
      failedCount,
      errors,
    };
  }
}
