import {
  Global,
  Module,
  Inject,
  OnApplicationShutdown,
  Logger,
} from "@nestjs/common";
import { redisInsStore } from "cache-manager-redis-yet";
import { createClient, RedisClientType } from "redis";

export const REDIS_CLIENT = "REDIS_CLIENT";

/**
 * Creates a cache-manager config that connects to Redis when available
 * and falls back silently to in-memory cache when Redis is offline locally.
 */
export async function createResilientRedisCacheOptions(
  ttlMs = 5 * 60 * 1000,
  onWarn?: (msg: string, err?: unknown) => void,
) {
  const url = process.env.REDIS_URL || "redis://localhost:6379";
  const client = createClient({
    url,
    socket: {
      connectTimeout: 2000,
      reconnectStrategy: (retries) => (retries >= 1 ? false : 200),
    },
  });

  let isReady = false;
  client.on("ready", () => {
    isReady = true;
  });
  client.on("error", (err) => {
    if (isReady) {
      onWarn?.("Redis cache client error (runtime)", err);
    }
  });

  try {
    await client.connect();
    return {
      store: redisInsStore(
        client as unknown as Parameters<typeof redisInsStore>[0],
        { ttl: ttlMs },
      ),
    };
  } catch (err) {
    try {
      if (client.isOpen) await client.disconnect();
    } catch {}
    onWarn?.("Redis unavailable; falling back to in-memory cache", err);
    return { ttl: ttlMs };
  }
}

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: async (): Promise<RedisClientType | null> => {
        const logger = new Logger("RedisClient");
        const url = process.env.REDIS_URL || "redis://localhost:6379";
        let isReady = false;
        const client: RedisClientType = createClient({
          url,
          socket: {
            connectTimeout: 2000,
            reconnectStrategy: (retries) => (retries >= 1 ? false : 200),
          },
        });

        client.on("ready", () => {
          isReady = true;
        });

        client.on("error", (err) => {
          if (isReady) {
            logger.warn(
              `Redis Client Error: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        });

        try {
          await client.connect();
          logger.log("Redis client connected and ready");
          return client;
        } catch {
          logger.warn(
            "Redis unavailable; running without Redis (database fallback active).",
          );
          try {
            if (client.isOpen) {
              await client.disconnect();
            }
          } catch {}
          return null;
        }
      },
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(
    @Inject(REDIS_CLIENT) private readonly client: RedisClientType | null,
  ) {}

  async onApplicationShutdown() {
    if (this.client?.isOpen) {
      await this.client.disconnect();
    }
  }
}
