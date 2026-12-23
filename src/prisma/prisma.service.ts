import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger("Database");

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log("✅ PostgreSQL Database connected ..!!");

      // ⚡ Auto-create pg_trgm extension and GIN indexes for lightning-fast search
      try {
        await this.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
        await this.$executeRawUnsafe(`
          CREATE INDEX IF NOT EXISTS products_name_trgm_idx ON products USING gin (name gin_trgm_ops);
          CREATE INDEX IF NOT EXISTS products_sku_trgm_idx ON products USING gin (sku gin_trgm_ops);
          CREATE INDEX IF NOT EXISTS products_slug_trgm_idx ON products USING gin (slug gin_trgm_ops);
          CREATE INDEX IF NOT EXISTS products_search_tags_trgm_idx ON products USING gin (search_tags gin_trgm_ops);
        `);
      } catch (idxError: any) {
        this.logger.warn(`pg_trgm index setup check: ${idxError?.message}`);
      }
    } catch (error) {
      this.logger.error("❌ Failed to connect to the database:", error);
      throw error;
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log("🧹 Database connection closed");
  }
}
