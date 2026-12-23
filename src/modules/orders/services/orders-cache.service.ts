import { Injectable, Inject, Logger } from "@nestjs/common";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import { Cache } from "cache-manager";

@Injectable()
export class OrdersCacheService {
  private readonly logger = new Logger(OrdersCacheService.name);

  constructor(@Inject(CACHE_MANAGER) private cacheManager: Cache) {}

  async clearOrdersCache(customerId?: string): Promise<void> {
    try {
      const store = (this.cacheManager as unknown as { stores?: unknown[]; store?: unknown }).stores?.[0] ||
        (this.cacheManager as unknown as { store?: unknown }).store;

      const client = (store as { client?: { keys: (p: string) => Promise<string[]>; del: (k: string[]) => Promise<number> } })?.client;

      if (client && typeof client.keys === "function") {
        const listKeys = await client.keys("orders:list:*");
        const customerPattern = customerId ? `orders:customer:${customerId}:*` : "orders:customer:*";
        const customerKeys = await client.keys(customerPattern);
        const allKeys = [...listKeys, ...customerKeys];

        if (allKeys.length > 0) {
          await client.del(allKeys);
          this.logger.log(`Redis cache cleared: ${allKeys.length} keys (customerId=${customerId ?? "all"})`);
          return;
        }
      }

      // Fallback via store iterator if Keyv store is used
      const iteratorStore = store as { iterator?: () => AsyncIterable<readonly [unknown, unknown]> };
      if (iteratorStore && typeof iteratorStore.iterator === "function") {
        for await (const [key] of iteratorStore.iterator()) {
          if (
            typeof key === "string" &&
            (key.startsWith("orders:list:") ||
              (customerId ? key.startsWith(`orders:customer:${customerId}:`) : key.startsWith("orders:customer:")))
          ) {
            await this.cacheManager.del(key);
          }
        }
      } else {
        // Fallback: full reset
        const clearFn = (this.cacheManager as unknown as { clear?: () => Promise<void>; reset?: () => Promise<void> });
        if (typeof clearFn.clear === "function") {
          await clearFn.clear();
        } else if (typeof clearFn.reset === "function") {
          await clearFn.reset();
        }
      }
    } catch (err) {
      this.logger.error("Cache clear failed:", err);
    }
  }
}
