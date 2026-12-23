import {
  Global,
  Module,
  Inject,
  OnApplicationShutdown,
  Logger,
} from "@nestjs/common";
import { createClient, RedisClientType } from "redis";

export const REDIS_CLIENT = "REDIS_CLIENT";

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: async (): Promise<RedisClientType | null> => {
        const logger = new Logger("RedisClient");
        const url = process.env.REDIS_URL || "redis://localhost:6379";
        const client: RedisClientType = createClient({
          url,
          socket: {
            reconnectStrategy: (retries) => Math.min(retries * 100, 3000),
          },
        });

        client.on("error", (err) => {
          logger.error(
            `Redis Client Error: ${err instanceof Error ? err.message : String(err)}`,
          );
        });

        try {
          await client.connect();
          logger.log("Redis client connected and ready");
          return client;
        } catch (err) {
          logger.warn(
            `Redis connection failed: ${err instanceof Error ? err.message : String(err)}. Falling back to database visitor tracking.`,
          );
          return client;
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
