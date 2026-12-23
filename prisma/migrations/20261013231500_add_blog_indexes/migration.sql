-- CreateIndex
CREATE INDEX IF NOT EXISTS "blogs_status_order_created_at_idx" ON "blogs"("status", "order" DESC, "created_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "blogs_author_id_idx" ON "blogs"("author_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "blogs_created_at_idx" ON "blogs"("created_at");
