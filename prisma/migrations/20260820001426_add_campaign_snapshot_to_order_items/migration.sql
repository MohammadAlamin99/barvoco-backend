-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "campaign_id" UUID,
ADD COLUMN     "original_price" DECIMAL(10,2);
