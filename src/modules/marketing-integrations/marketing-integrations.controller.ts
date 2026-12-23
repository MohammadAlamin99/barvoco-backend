import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Header,
  Req,
} from "@nestjs/common";
import { Request } from "express";
import { MarketingIntegrationsService } from "./marketing-integrations.service";
import { UpdateMarketingIntegrationsDto } from "./dto/update-marketing-integrations.dto";

@Controller()
export class MarketingIntegrationsController {
  constructor(
    private readonly marketingIntegrationsService: MarketingIntegrationsService,
  ) {}

  @Get("marketing-settings")
  async getSettings() {
    return await this.marketingIntegrationsService.getSettings();
  }

  @Get("marketing-settings/public")
  async getPublicSettings() {
    return await this.marketingIntegrationsService.getPublicSettings();
  }

  @Patch("marketing-settings")
  async updateSettings(@Body() dto: UpdateMarketingIntegrationsDto) {
    return await this.marketingIntegrationsService.updateSettings(dto);
  }

  @Post("marketing-settings/test-ga4")
  async testGa4(
    @Body() body: { propertyId?: string; credentialsJson?: string },
  ) {
    return await this.marketingIntegrationsService.testGa4(
      body?.propertyId,
      body?.credentialsJson,
    );
  }

  private getBaseUrl(req: Request): string {
    if (process.env.FRONTEND_URL) {
      const firstOrigin = process.env.FRONTEND_URL.split(",")[0].trim();
      if (firstOrigin && firstOrigin.startsWith("http")) return firstOrigin;
    }
    const host = req.get("host");
    if (
      host &&
      (host.includes("barvoco.com") ||
        host.includes("codeandget.com") ||
        host.includes("localhost"))
    ) {
      return `${req.protocol}://${host}`;
    }
    return "https://barvoco.com";
  }

  @Get("api/sitemaps.xml")
  @Header("Content-Type", "application/xml")
  async getSitemap(@Req() req: Request) {
    return await this.marketingIntegrationsService.generateSitemapXml(
      this.getBaseUrl(req),
    );
  }

  @Get("sitemap.xml")
  @Header("Content-Type", "application/xml")
  async getSitemapRoot(@Req() req: Request) {
    return await this.marketingIntegrationsService.generateSitemapXml(
      this.getBaseUrl(req),
    );
  }

  @Get("feed/product-catalog.csv")
  @Header("Content-Type", "text/csv")
  async getFacebookFeed(@Req() req: Request) {
    return await this.marketingIntegrationsService.generateFacebookFeedCsv(
      this.getBaseUrl(req),
    );
  }
}
