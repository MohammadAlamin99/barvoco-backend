import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { BetaAnalyticsDataClient } from "@google-analytics/data";
import { PrismaService } from "src/prisma/prisma.service";
import * as path from "path";
import * as fs from "fs";

export interface TrafficStats {
  activeUsers: number;
  totalVisitors: number; // sessions
  views: number;
}

export interface DeviceStats {
  mobile: number;
  desktop: number;
  tab: number;
}

@Injectable()
export class GoogleAnalyticsService implements OnModuleInit {
  private readonly logger = new Logger(GoogleAnalyticsService.name);
  private client: BetaAnalyticsDataClient | null = null;
  private propertyId = (process.env.GA4_PROPERTY_ID || "").trim();
  private cache = new Map<string, { data: any; expiry: number }>();

  constructor(private readonly prisma: PrismaService) {
    this.initClient();
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async reloadConfiguration(): Promise<void> {
    this.cache.clear();
    await this.initClient();
  }

  async testCredentials(
    testPropertyId?: string,
    testCredentialsJson?: string,
  ): Promise<{ success: boolean; message: string; activeUsers?: number }> {
    try {
      let testClient: BetaAnalyticsDataClient | null = null;
      const propId = (testPropertyId || this.propertyId || "").trim();

      if (testCredentialsJson && testCredentialsJson.trim()) {
        const creds = JSON.parse(testCredentialsJson.trim());
        testClient = new BetaAnalyticsDataClient({ credentials: creds });
      } else if (this.client) {
        testClient = this.client;
      }

      if (!testClient) {
        return {
          success: false,
          message: "No Google Analytics Service Account credentials provided.",
        };
      }
      if (!propId) {
        return {
          success: false,
          message: "Google Analytics 4 Property ID is required.",
        };
      }

      const [response] = await testClient.runRealtimeReport({
        property: `properties/${propId}`,
        metrics: [{ name: "activeUsers" }],
      });

      const activeUsers = Number(
        response.rows?.[0]?.metricValues?.[0]?.value || 0,
      );

      return {
        success: true,
        message: `Connected successfully to GA4 Property ${propId}! Active users right now: ${activeUsers}`,
        activeUsers,
      };
    } catch (e: any) {
      return {
        success: false,
        message: `GA4 Connection failed: ${e?.message || String(e)}`,
      };
    }
  }

  public async initClient() {
    try {
      let credentials: any = null;

      // 1. Try loading from database first (Dynamic settings from UI)
      try {
        const dbSettings = await this.prisma.marketingIntegrationSettings.findUnique({
          where: { id: 1 },
        });

        if (dbSettings) {
          if (dbSettings.ga4PropertyId) {
            this.propertyId = dbSettings.ga4PropertyId.trim();
          }
          if (dbSettings.ga4CredentialsJson && dbSettings.ga4CredentialsJson.trim()) {
            if (dbSettings.ga4Enabled !== false) {
              try {
                credentials = JSON.parse(dbSettings.ga4CredentialsJson.trim());
                this.client = new BetaAnalyticsDataClient({ credentials });
                this.logger.log(
                  `✅ Google Analytics client initialized successfully from Database for Property: ${this.propertyId || "(unset)"}`,
                );
                return;
              } catch (parseErr) {
                this.logger.error("Failed to parse GA4 JSON credentials from Database");
              }
            } else {
              this.client = null;
              this.logger.log("ℹ️ Google Analytics is disabled in settings.");
              return;
            }
          }
        }
      } catch (dbErr) {
        this.logger.warn(`Could not load GA4 settings from database: ${dbErr}`);
      }

      // 2. Direct JSON from environment variable
      if (process.env.GA4_CREDENTIALS_JSON) {
        try {
          credentials = JSON.parse(process.env.GA4_CREDENTIALS_JSON);
        } catch (e) {
          this.logger.error(
            "Failed to parse GA4_CREDENTIALS_JSON environment variable",
          );
        }
      } else if (process.env.GA4_KEY_BASE64) {
        // 3. Base64 encoded JSON credentials
        try {
          const decoded = Buffer.from(
            process.env.GA4_KEY_BASE64,
            "base64",
          ).toString("utf-8");
          credentials = JSON.parse(decoded);
        } catch (e) {
          this.logger.error(
            "Failed to parse GA4_KEY_BASE64 environment variable",
          );
        }
      }

      if (credentials) {
        this.client = new BetaAnalyticsDataClient({ credentials });
        this.logger.log(
          "✅ Google Analytics client initialized successfully from environment credentials",
        );
        return;
      }

      // 4. Fallback to key file only if it actually exists
      const keyPath =
        process.env.GA4_KEY_PATH ||
        path.resolve(process.cwd(), "google-analytics-key.json");

      if (fs.existsSync(keyPath)) {
        this.client = new BetaAnalyticsDataClient({ keyFilename: keyPath });
        this.logger.log(
          `✅ Google Analytics client initialized successfully from file: ${keyPath}`,
        );
        return;
      }

      // If credentials are not present, do not initialize client (prevents crash)
      this.logger.log(
        "ℹ️ Google Analytics credentials not configured yet. Live visitor tracking uses local DB/Redis session tracking.",
      );
      this.client = null;
    } catch (e) {
      this.logger.warn(
        `Failed to initialize GA4 client: ${e instanceof Error ? e.message : String(e)}`,
      );
      this.client = null;
    }
  }

  async onModuleInit() {
    await this.initClient();

    if (!this.client || !this.propertyId) {
      this.logger.log("GA4 client not active; skipping historical sync.");
      return;
    }

    // Initial sync of historical stats in the background so PostgreSQL is populated
    setTimeout(() => {
      if (!this.client || !this.propertyId) return;
      this.syncDailySnapshots(60).catch((err) =>
        this.logger.warn(`Initial GA4 sync error: ${err?.message || err}`),
      );
    }, 3000);
  }

  /**
   * Realtime active users strictly within the last 5 minutes
   */
  async getRealtimeActiveUsers(): Promise<number> {
    const cacheKey = "ga4:realtime:5min";
    const cached = this.getFromCache<number>(cacheKey);
    if (cached !== null) return cached;

    if (!this.client || !this.propertyId) return 0;

    try {
      const [response] = await this.client.runRealtimeReport({
        property: `properties/${this.propertyId}`,
        metrics: [{ name: "activeUsers" }],
        minuteRanges: [
          {
            name: "last-5-minutes",
            startMinutesAgo: 4,
            endMinutesAgo: 0,
          },
        ],
      });
      let activeUsers = 0;
      if (response.rows && response.rows.length > 0) {
        for (const row of response.rows) {
          activeUsers += Number(row.metricValues?.[0]?.value || 0);
        }
      }
      this.setCache(cacheKey, activeUsers, 15 * 1000); // 15 sec cache
      return activeUsers;
    } catch (e) {
      this.logger.warn(
        `GA4 Realtime warning: ${e instanceof Error ? e.message : String(e)}`,
      );
      return 0;
    }
  }

  /**
   * Device breakdown of realtime active users in last 5 minutes
   */
  async getRealtimeDeviceBreakdown(): Promise<DeviceStats> {
    const defaultStats: DeviceStats = { mobile: 0, desktop: 0, tab: 0 };
    if (!this.client || !this.propertyId) return defaultStats;

    const cacheKey = "ga4:realtime:devices:5min";
    const cached = this.getFromCache<DeviceStats>(cacheKey);
    if (cached !== null) return cached;

    try {
      const [response] = await this.client.runRealtimeReport({
        property: `properties/${this.propertyId}`,
        metrics: [{ name: "activeUsers" }],
        dimensions: [{ name: "deviceCategory" }],
        minuteRanges: [
          {
            name: "last-5-minutes",
            startMinutesAgo: 4,
            endMinutesAgo: 0,
          },
        ],
      });

      const stats: DeviceStats = { ...defaultStats };
      response.rows?.forEach((row) => {
        const device = row.dimensionValues?.[0]?.value?.toLowerCase();
        const count = Number(row.metricValues?.[0]?.value || 0);
        if (device === "mobile") stats.mobile += count;
        else if (device === "desktop") stats.desktop += count;
        else if (device === "tablet") stats.tab += count;
      });
      this.setCache(cacheKey, stats, 15 * 1000);
      return stats;
    } catch (e) {
      this.logger.warn(
        `GA4 Realtime device report warning: ${e instanceof Error ? e.message : String(e)}`,
      );
      return defaultStats;
    }
  }

  /**
   * Traffic metrics for a given date range
   */
  async getTrafficSummary(
    startDate: string,
    endDate: string,
  ): Promise<TrafficStats | null> {
    const cacheKey = `ga4:traffic:${startDate}:${endDate}`;
    const cached = this.getFromCache<TrafficStats>(cacheKey);
    if (cached !== null) return cached;

    if (!this.client || !this.propertyId) return null;

    try {
      const [response] = await this.client.runReport({
        property: `properties/${this.propertyId}`,
        dateRanges: [{ startDate, endDate }],
        metrics: [
          { name: "activeUsers" },
          { name: "sessions" },
          { name: "screenPageViews" },
        ],
      });

      const activeUsers = Number(
        response.rows?.[0]?.metricValues?.[0]?.value || 0,
      );
      const totalVisitors = Number(
        response.rows?.[0]?.metricValues?.[1]?.value || 0,
      );
      const views = Number(response.rows?.[0]?.metricValues?.[2]?.value || 0);

      const result: TrafficStats = { activeUsers, totalVisitors, views };
      this.setCache(cacheKey, result, 5 * 60 * 1000); // 5 min cache
      return result;
    } catch (e) {
      this.logger.warn(
        `GA4 Report warning: ${e instanceof Error ? e.message : String(e)}`,
      );
      return null;
    }
  }

  /**
   * Device breakdown for a given date range
   */
  async getDeviceBreakdown(
    startDate: string,
    endDate: string,
  ): Promise<DeviceStats> {
    const defaultStats: DeviceStats = { mobile: 0, desktop: 0, tab: 0 };
    if (!this.client || !this.propertyId) return defaultStats;

    try {
      const [response] = await this.client.runReport({
        property: `properties/${this.propertyId}`,
        dateRanges: [{ startDate, endDate }],
        metrics: [{ name: "activeUsers" }],
        dimensions: [{ name: "deviceCategory" }],
      });

      const stats: DeviceStats = { ...defaultStats };
      response.rows?.forEach((row) => {
        const device = row.dimensionValues?.[0]?.value?.toLowerCase();
        const count = Number(row.metricValues?.[0]?.value || 0);
        if (device === "mobile") stats.mobile += count;
        else if (device === "desktop") stats.desktop += count;
        else if (device === "tablet") stats.tab += count;
      });
      return stats;
    } catch (e) {
      this.logger.warn(
        `GA4 Device report warning: ${e instanceof Error ? e.message : String(e)}`,
      );
      return defaultStats;
    }
  }

  /**
   * Device breakdown grouped by date for charts
   */
  async getDeviceBreakdownByDate(
    startDate: string,
    endDate: string,
  ): Promise<Map<string, DeviceStats>> {
    const map = new Map<string, DeviceStats>();
    if (!this.client || !this.propertyId) return map;

    const cacheKey = `ga4:devices:by-date:${startDate}:${endDate}`;
    const cached = this.getFromCache<Map<string, DeviceStats>>(cacheKey);
    if (cached !== null) return cached;

    try {
      const [response] = await this.client.runReport({
        property: `properties/${this.propertyId}`,
        dateRanges: [{ startDate, endDate }],
        metrics: [{ name: "activeUsers" }],
        dimensions: [{ name: "date" }, { name: "deviceCategory" }],
      });

      response.rows?.forEach((row) => {
        const rawDate = row.dimensionValues?.[0]?.value;
        if (!rawDate || rawDate.length !== 8) return;
        const formattedDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
        const device = row.dimensionValues?.[1]?.value?.toLowerCase();
        const count = Number(row.metricValues?.[0]?.value || 0);

        const current = map.get(formattedDate) || {
          mobile: 0,
          desktop: 0,
          tab: 0,
        };
        if (device === "mobile") current.mobile += count;
        else if (device === "desktop") current.desktop += count;
        else if (device === "tablet") current.tab += count;
        map.set(formattedDate, current);
      });

      this.setCache(cacheKey, map, 5 * 60 * 1000);
      return map;
    } catch (e) {
      this.logger.warn(
        `GA4 Device by date report warning: ${e instanceof Error ? e.message : String(e)}`,
      );
      return map;
    }
  }

  /**
   * Device breakdown grouped by hour for a specific day
   */
  async getDeviceBreakdownByHour(
    targetDate: string,
  ): Promise<Map<number, DeviceStats>> {
    const map = new Map<number, DeviceStats>();
    if (!this.client || !this.propertyId) return map;

    const cacheKey = `ga4:devices:by-hour:${targetDate}`;
    const cached = this.getFromCache<Map<number, DeviceStats>>(cacheKey);
    if (cached !== null) return cached;

    try {
      const [response] = await this.client.runReport({
        property: `properties/${this.propertyId}`,
        dateRanges: [{ startDate: targetDate, endDate: targetDate }],
        metrics: [{ name: "activeUsers" }],
        dimensions: [{ name: "hour" }, { name: "deviceCategory" }],
      });

      response.rows?.forEach((row) => {
        const hourStr = row.dimensionValues?.[0]?.value;
        if (!hourStr) return;
        const hour = parseInt(hourStr, 10);
        if (isNaN(hour)) return;

        const device = row.dimensionValues?.[1]?.value?.toLowerCase();
        const count = Number(row.metricValues?.[0]?.value || 0);

        const current = map.get(hour) || {
          mobile: 0,
          desktop: 0,
          tab: 0,
        };
        if (device === "mobile") current.mobile += count;
        else if (device === "desktop") current.desktop += count;
        else if (device === "tablet") current.tab += count;
        map.set(hour, current);
      });

      this.setCache(cacheKey, map, 2 * 60 * 1000);
      return map;
    } catch (e) {
      this.logger.warn(
        `GA4 Device by hour report warning: ${e instanceof Error ? e.message : String(e)}`,
      );
      return map;
    }
  }

  /**
   * Synchronize daily statistics from GA4 into PostgreSQL
   */
  async syncDailySnapshots(days: number = 30): Promise<number> {
    if (!this.client || !this.propertyId) return 0;

    try {
      const startDate = `${days}daysAgo`;
      const endDate = "today";

      const [report] = await this.client.runReport({
        property: `properties/${this.propertyId}`,
        dateRanges: [{ startDate, endDate }],
        metrics: [
          { name: "activeUsers" },
          { name: "sessions" },
          { name: "screenPageViews" },
        ],
        dimensions: [{ name: "date" }],
      });

      let count = 0;
      if (report.rows?.length) {
        for (const row of report.rows) {
          const rawDate = row.dimensionValues?.[0]?.value; // e.g. "20261021"
          if (!rawDate || rawDate.length !== 8) continue;
          const formattedDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;

          const activeUsers = Number(row.metricValues?.[0]?.value || 0);
          const sessions = Number(row.metricValues?.[1]?.value || 0);
          const pageViews = Number(row.metricValues?.[2]?.value || 0);

          await this.prisma.dailyAnalyticsSnapshot.upsert({
            where: { date: formattedDate },
            update: {
              activeUsers,
              sessions,
              pageViews,
            },
            create: {
              date: formattedDate,
              activeUsers,
              sessions,
              pageViews,
            },
          });
          count++;
        }
      }
      this.logger.log(
        `Synced ${count} daily snapshots from GA4 into PostgreSQL`,
      );
      return count;
    } catch (e: any) {
      this.logger.warn(`Failed to sync GA4 snapshots: ${e?.message || e}`);
      return 0;
    }
  }

  private getFromCache<T>(key: string): T | null {
    const item = this.cache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiry) {
      this.cache.delete(key);
      return null;
    }
    return item.data as T;
  }

  private setCache(key: string, data: any, ttlMs: number) {
    this.cache.set(key, { data, expiry: Date.now() + ttlMs });
  }
}
