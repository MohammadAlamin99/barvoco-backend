-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "image" VARCHAR(500);

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "campaign_id" UUID,
ADD COLUMN     "original_price" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "shipping_zone_key" TEXT;

-- CreateTable
CREATE TABLE "payment_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "cod_enabled" BOOLEAN NOT NULL DEFAULT true,
    "online_payment_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_integration_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "sitemapEnabled" BOOLEAN NOT NULL DEFAULT true,
    "gtmId" TEXT,
    "googleVerificationCode" TEXT,
    "fbFeedEnabled" BOOLEAN NOT NULL DEFAULT false,
    "fbPixelId" TEXT,
    "fbPixelAccessTokenEnc" TEXT,
    "fbPixelTestEventId" TEXT,
    "fbDomainVerificationCode" TEXT,
    "tiktokPixelId" TEXT,
    "tiktokPixelAccessTokenEnc" TEXT,
    "tiktokTestEventId" TEXT,
    "baseScript" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketing_integration_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sms_settings" (
    "id" TEXT NOT NULL,
    "activeProvider" TEXT DEFAULT 'bd-bulk-sms',
    "providers" JSONB NOT NULL DEFAULT '[]',
    "triggers" JSONB NOT NULL DEFAULT '{"orderPlaced":true,"orderConfirmed":false,"orderDelivered":false,"orderCanceled":false,"adminNotification":false,"accountRegistered":false,"accountLogin":false}',
    "orderMessage" TEXT,
    "authMessage" TEXT,
    "adminMessage" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sms_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "popup_banners" (
    "id" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "link_url" TEXT,
    "show_once" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "popup_banners_pkey" PRIMARY KEY ("id")
);

