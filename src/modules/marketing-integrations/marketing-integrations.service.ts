import { Injectable, Optional } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { GoogleAnalyticsService } from "src/modules/analytics/google-analytics.service";
import { UpdateMarketingIntegrationsDto } from "./dto/update-marketing-integrations.dto";

@Injectable()
export class MarketingIntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly googleAnalyticsService?: GoogleAnalyticsService,
  ) {}

  async getSettings() {
    let settings = await this.prisma.marketingIntegrationSettings.findUnique({
      where: { id: 1 },
    });

    if (!settings) {
      settings = await this.prisma.marketingIntegrationSettings.create({
        data: { id: 1 },
      });
    }

    return {
      sitemapEnabled: settings.sitemapEnabled,
      gtmId: settings.gtmId || "",
      googleVerificationCode: settings.googleVerificationCode || "",
      fbFeedEnabled: settings.fbFeedEnabled,
      fbPixelId: settings.fbPixelId || "",
      fbPixelAccessToken: settings.fbPixelAccessTokenEnc || "",
      fbPixelTestEventId: settings.fbPixelTestEventId || "",
      fbDomainVerificationCode: settings.fbDomainVerificationCode || "",
      tiktokPixelId: settings.tiktokPixelId || "",
      tiktokPixelAccessToken: settings.tiktokPixelAccessTokenEnc || "",
      tiktokTestEventId: settings.tiktokTestEventId || "",
      baseScript: settings.baseScript || "",
      headerScript: settings.headerScript || "",
      footerScript: settings.footerScript || "",
      ga4Enabled: settings.ga4Enabled ?? false,
      ga4PropertyId: settings.ga4PropertyId || "",
      ga4MeasurementId: settings.ga4MeasurementId || "",
      ga4CredentialsJson: settings.ga4CredentialsJson || "",
    };
  }

  async updateSettings(dto: UpdateMarketingIntegrationsDto) {
    const data: any = {};

    if (dto.sitemapEnabled !== undefined)
      data.sitemapEnabled = dto.sitemapEnabled;
    if (dto.gtmId !== undefined) data.gtmId = dto.gtmId;
    if (dto.googleVerificationCode !== undefined)
      data.googleVerificationCode = dto.googleVerificationCode;
    if (dto.fbFeedEnabled !== undefined) data.fbFeedEnabled = dto.fbFeedEnabled;
    if (dto.fbPixelId !== undefined) data.fbPixelId = dto.fbPixelId;
    if (dto.fbPixelAccessToken !== undefined)
      data.fbPixelAccessTokenEnc = dto.fbPixelAccessToken;
    if (dto.fbPixelTestEventId !== undefined)
      data.fbPixelTestEventId = dto.fbPixelTestEventId;
    if (dto.fbDomainVerificationCode !== undefined)
      data.fbDomainVerificationCode = dto.fbDomainVerificationCode;
    if (dto.tiktokPixelId !== undefined) data.tiktokPixelId = dto.tiktokPixelId;
    if (dto.tiktokPixelAccessToken !== undefined)
      data.tiktokPixelAccessTokenEnc = dto.tiktokPixelAccessToken;
    if (dto.tiktokTestEventId !== undefined)
      data.tiktokTestEventId = dto.tiktokTestEventId;
    if (dto.baseScript !== undefined) data.baseScript = dto.baseScript;
    if (dto.headerScript !== undefined) data.headerScript = dto.headerScript;
    if (dto.footerScript !== undefined) data.footerScript = dto.footerScript;
    if (dto.ga4Enabled !== undefined) data.ga4Enabled = dto.ga4Enabled;
    if (dto.ga4PropertyId !== undefined) data.ga4PropertyId = dto.ga4PropertyId;
    if (dto.ga4MeasurementId !== undefined)
      data.ga4MeasurementId = dto.ga4MeasurementId;
    if (dto.ga4CredentialsJson !== undefined)
      data.ga4CredentialsJson = dto.ga4CredentialsJson;

    const updated = await this.prisma.marketingIntegrationSettings.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
    });

    if (
      dto.ga4Enabled !== undefined ||
      dto.ga4PropertyId !== undefined ||
      dto.ga4CredentialsJson !== undefined
    ) {
      if (this.googleAnalyticsService) {
        await this.googleAnalyticsService.reloadConfiguration().catch(() => {});
      }
    }

    return {
      sitemapEnabled: updated.sitemapEnabled,
      gtmId: updated.gtmId || "",
      googleVerificationCode: updated.googleVerificationCode || "",
      fbFeedEnabled: updated.fbFeedEnabled,
      fbPixelId: updated.fbPixelId || "",
      fbPixelAccessToken: updated.fbPixelAccessTokenEnc || "",
      fbPixelTestEventId: updated.fbPixelTestEventId || "",
      fbDomainVerificationCode: updated.fbDomainVerificationCode || "",
      tiktokPixelId: updated.tiktokPixelId || "",
      tiktokPixelAccessToken: updated.tiktokPixelAccessTokenEnc || "",
      tiktokTestEventId: updated.tiktokTestEventId || "",
      baseScript: updated.baseScript || "",
      headerScript: updated.headerScript || "",
      footerScript: updated.footerScript || "",
      ga4Enabled: updated.ga4Enabled ?? false,
      ga4PropertyId: updated.ga4PropertyId || "",
      ga4MeasurementId: updated.ga4MeasurementId || "",
      ga4CredentialsJson: updated.ga4CredentialsJson || "",
    };
  }

  async testGa4(propertyId?: string, credentialsJson?: string) {
    if (!this.googleAnalyticsService) {
      return {
        success: false,
        message: "Google Analytics service is not initialized in backend.",
      };
    }
    return await this.googleAnalyticsService.testCredentials(
      propertyId,
      credentialsJson,
    );
  }

  /**
   * Public storefront settings (safe to expose publicly)
   */
  async getPublicSettings() {
    const settings = await this.getSettings();
    return {
      sitemapEnabled: settings.sitemapEnabled,
      gtmId: settings.gtmId,
      googleVerificationCode: settings.googleVerificationCode,
      fbPixelId: settings.fbPixelId,
      fbPixelTestEventId: settings.fbPixelTestEventId,
      fbDomainVerificationCode: settings.fbDomainVerificationCode,
      tiktokPixelId: settings.tiktokPixelId,
      tiktokTestEventId: settings.tiktokTestEventId,
      baseScript: settings.baseScript,
      headerScript: settings.headerScript,
      footerScript: settings.footerScript,
      ga4MeasurementId: settings.ga4MeasurementId,
    };
  }

  async generateSitemapXml(host: string): Promise<string> {
    const settings = await this.prisma.marketingIntegrationSettings.findUnique({
      where: { id: 1 },
    });

    if (settings && !settings.sitemapEnabled) {
      return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`;
    }

    const cleanHost = (host || "").split(",")[0].trim();
    const baseUrl = cleanHost.startsWith("http")
      ? cleanHost
      : `https://${cleanHost || "barvoco.com"}`;

    // Get published categories and products
    const [categories, products] = await Promise.all([
      this.prisma.categories.findMany({
        where: { status: "active" },
        select: { slug: true, updated_at: true },
      }),
      this.prisma.products.findMany({
        where: { status: "PUBLISHED" },
        select: { slug: true, updated_at: true },
      }),
    ]);

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

    // Static pages
    xml += `  <url>\n    <loc>${baseUrl}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>\n`;

    // Categories
    categories.forEach((cat) => {
      xml += `  <url>\n    <loc>${baseUrl}/category/${cat.slug}</loc>\n    <lastmod>${cat.updated_at.toISOString()}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
    });

    // Products
    products.forEach((prod) => {
      xml += `  <url>\n    <loc>${baseUrl}/product/${prod.slug}</loc>\n    <lastmod>${prod.updated_at.toISOString()}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>\n`;
    });

    xml += `</urlset>`;
    return xml;
  }

  /**
   * Facebook Data Feed CSV Generator
   */
  async generateFacebookFeedCsv(host: string): Promise<string> {
    const settings = await this.prisma.marketingIntegrationSettings.findUnique({
      where: { id: 1 },
    });

    if (settings && !settings.fbFeedEnabled) {
      return `id,title,description,availability,condition,price,link,image_link,brand`;
    }

    const cleanHost = (host || "").split(",")[0].trim();
    const baseUrl = cleanHost.startsWith("http")
      ? cleanHost
      : `https://${cleanHost || "barvoco.com"}`;

    const products = await this.prisma.products.findMany({
      where: {
        status: "PUBLISHED",
        quantity: { gt: 0 },
      },
      include: {
        brand: true,
      },
    });

    const headers = [
      "id",
      "title",
      "description",
      "availability",
      "condition",
      "price",
      "link",
      "image_link",
      "brand",
    ];

    const rows = products.map((product) => {
      const cleanTitle = `"${(product.name || "").replace(/"/g, '""')}"`;
      const cleanDesc = `"${(
        product.short_description ||
        product.description ||
        ""
      )
        .replace(/<[^>]*>?/gm, "")
        .replace(/"/g, '""')
        .substring(0, 5000)}"`;
      const availability = product.quantity > 0 ? "in stock" : "out of stock";
      const price = `${Number(product.sell_price || product.regular_price).toFixed(2)} BDT`;
      const link = `${baseUrl}/product/${product.slug}`;

      let imageLink = `${baseUrl}/placeholder.png`;
      if (
        product.images &&
        Array.isArray(product.images) &&
        product.images.length > 0
      ) {
        const img: any = product.images[0];
        const rawUrl =
          typeof img === "string" ? img : img?.url || img?.src || "";
        if (rawUrl) {
          imageLink = rawUrl.startsWith("http")
            ? rawUrl
            : `${baseUrl}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;
        }
      }

      const brandName = `"${(product.brand?.name || "Generic").replace(/"/g, '""')}"`;

      return [
        product.id,
        cleanTitle,
        cleanDesc,
        availability,
        "new",
        price,
        link,
        imageLink,
        brandName,
      ].join(",");
    });

    return [headers.join(","), ...rows].join("\n");
  }
}
