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
        const trgmIndexes = [
          `CREATE INDEX IF NOT EXISTS products_name_trgm_idx ON products USING gin (name gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS products_sku_trgm_idx ON products USING gin (sku gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS products_slug_trgm_idx ON products USING gin (slug gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS products_barcode_trgm_idx ON products USING gin (barcode gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS products_search_tags_trgm_idx ON products USING gin (search_tags gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS products_meta_tags_trgm_idx ON products USING gin (meta_tags gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS products_short_desc_trgm_idx ON products USING gin (short_description gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS categories_name_trgm_idx ON categories USING gin (name gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS categories_slug_trgm_idx ON categories USING gin (slug gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS brands_name_trgm_idx ON brands USING gin (name gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS tags_name_trgm_idx ON tags USING gin (name gin_trgm_ops);`,
          `CREATE INDEX IF NOT EXISTS tags_slug_trgm_idx ON tags USING gin (slug gin_trgm_ops);`,
        ];
        for (const sql of trgmIndexes) {
          await this.$executeRawUnsafe(sql);
        }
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
