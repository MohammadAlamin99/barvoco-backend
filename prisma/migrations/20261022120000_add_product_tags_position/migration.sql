-- AlterTable
ALTER TABLE "product_tags" ADD COLUMN IF NOT EXISTS "position" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "product_tags_tag_id_position_idx" ON "product_tags"("tag_id", "position");
