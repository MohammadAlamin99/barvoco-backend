import { Injectable } from "@nestjs/common";
import { ProductStatus } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { InventoryQueryDto } from "./dto/inventory-query.dto";

export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  status: ProductStatus;
}

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async getGlobalThreshold(): Promise<number> {
    const setting = await this.prisma.globalSettings.findUnique({
      where: {
        id: 1,
      },
    });

    return setting?.low_stock_threshold ?? 5;
  }

  async updateGlobalThreshold(threshold: number) {
    return await this.prisma.globalSettings.update({
      where: {
        id: 1,
      },
      data: {
        low_stock_threshold: threshold,
      },
    });
  }

  async getInventoryDashboard(query: InventoryQueryDto) {
    const threshold = await this.getGlobalThreshold();

    const products = await this.prisma.products.findMany({
      where: {
        name: query.search
          ? {
              contains: query.search,
              mode: "insensitive",
            }
          : undefined,
      },
      include: {
        variants: true,
        category: {
          select: {
            name: true,
          },
        },
      },
    });

    let totalUnitsOnHand = 0;
    let totalCapitalValue = 0;
    let totalInventoryValue = 0;

    const lowStockItems: InventoryItem[] = [];

    const productList = products.map((product) => {
      const currentStock =
        product.is_variant_mandatory && product.variants.length > 0
          ? product.variants.reduce((sum, variant) => sum + variant.stock, 0)
          : product.quantity;

      totalUnitsOnHand += currentStock;
      totalCapitalValue += currentStock * Number(product.cost_price);
      totalInventoryValue += currentStock * Number(product.sell_price);

      const item = {
        id: product.id,
        name: product.name,
        category: product.category?.name ?? "N/A",
        price: Number(product.sell_price),
        stock: currentStock,
        status: product.status,
      };

      if (currentStock <= threshold) {
        lowStockItems.push(item);
      }

      return item;
    });

    switch (query.sortBy) {
      case "stock_low":
        productList.sort((a, b) => a.stock - b.stock);
        break;

      case "stock_high":
        productList.sort((a, b) => b.stock - a.stock);
        break;
    }

    // Sort inventory alerts by lowest stock first (critical items at top)
    lowStockItems.sort((a, b) => a.stock - b.stock);

    return {
      stats: {
        totalProductsCount: products.length,
        totalUnitsOnHand,
        lowStockCount: lowStockItems.length,
        totalCapitalValue: Math.round(totalCapitalValue),
        totalInventoryValue: Math.round(totalInventoryValue),
      },
      productList,
      inventoryAlerts: lowStockItems,
      currentThreshold: threshold,
    };
  }
}
