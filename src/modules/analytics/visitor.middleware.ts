import { Injectable, NestMiddleware, Inject, Logger } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { PrismaService } from "src/prisma/prisma.service";
import { REDIS_CLIENT } from "src/redis/redis.module";
import { RedisClientType } from "redis";

/** Shared device-type detector so middleware and dashboard stay consistent. */
export function detectDeviceType(
  userAgent: string,
): "mobile" | "tab" | "desktop" {
  const ua = (userAgent || "").toLowerCase();
  if (/ipad|tablet|playbook|silk/i.test(ua)) return "tab";
  if (
    /mobile|iphone|ipod|android|blackberry|opera mini|windows phone/i.test(ua)
  )
    return "mobile";
  return "desktop";
}

@Injectable()
export class VisitorMiddleware implements NestMiddleware {
  private readonly logger = new Logger(VisitorMiddleware.name);

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType | null,
    private readonly prisma: PrismaService,
  ) {}

  use(req: Request, _res: Response, next: NextFunction) {
    // Fire-and-forget — never block the request
    this.track(req).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Visitor tracking failed: ${msg}`);
    });
    next();
  }

  private async track(req: Request): Promise<void> {
    const path = req.path || "";

    // Only track real storefront browser pings (/api/v1/visitor-ping)
    // This prevents Next.js SSR, Admin dashboard APIs, and static/media requests
    // from inflating "Online Now" and "Unique Visitors" counts.
    if (
      req.method !== "GET" ||
      !path.endsWith("/visitor-ping") ||
      req.headers["x-admin-request"] === "true"
    ) {
      return;
    }

    // 🛑 Bot / Crawler Filter: Never write DB tracking queries for automated bots & scrapers
    const ua = (req.headers["user-agent"] as string) || "";
    if (
      !ua ||
      /bot|crawl|spider|slurp|scrape|curl|wget|python|axios|headless|node|undici|bytespider|yandex|semrush|ahrefs|petalbot|dotbot|googlebot|bingbot/i.test(
        ua,
      )
    ) {
      return;
    }

    const rawIp =
      (req.headers["cf-connecting-ip"] as string) ||
      ((req.headers["x-forwarded-for"] as string) || "").split(",")[0].trim() ||
      (req.headers["x-real-ip"] as string) ||
      req.ip ||
      req.socket.remoteAddress ||
      "127.0.0.1";
    const ip = rawIp.trim().replace(/^::ffff:/, "");

    const today = new Date(Date.now() + 6 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const client = this.redis?.isOpen ? this.redis : null;

    // Detect device type once — used for both "online now" and daily trend
    const deviceType = detectDeviceType(ua);
    const visitorId = (
      (req.headers["x-visitor-id"] as string) ||
      (req.cookies?.["visitor_id"] as string) ||
      ""
    ).trim();
    if (!/^v_[a-z0-9]{6,16}_\d{10,15}$/.test(visitorId)) {
      return;
    }
    const redisMember = `${ip}:${visitorId}`;

    let alreadySeen = false;
    let alreadyPersisted = false;

    if (client) {
      try {
        // Anti-bot IP cap: allow at most 15 distinct visitor IDs per IP per day
        const ipCapKey = `visitor:ip_cap:${ip}:${today}`;
        await client.sAdd(ipCapKey, visitorId);
        await client.expire(ipCapKey, 24 * 60 * 60);
        const ipVisitorCount = await client.sCard(ipCapKey);
        if (ipVisitorCount > 15) {
          return;
        }

        await client.zAdd(`visitor:online:${deviceType}`, [
          { score: Date.now(), value: redisMember },
        ]);

        const dailyKey = `visitor:daily:${today}`;
        await client.pfAdd(dailyKey, redisMember);
        await client.expire(dailyKey, 48 * 60 * 60);

        const seenKey = `visitor:seen:${redisMember}:${today}`;
        alreadySeen = Boolean(await client.get(seenKey));
        alreadyPersisted = Boolean(
          await client.get(`visitor:db-seen:${ip}:${today}`),
        );

        if (!alreadySeen) {
          await client.incr("visitor:total_count");
          const deviceKey = `visitor:device:${today}:${deviceType}`;
          await client.incr(deviceKey);
          await client.expire(deviceKey, 30 * 24 * 60 * 60);
          await client.set(seenKey, "1", { EX: 24 * 60 * 60 });
        }
      } catch (e) {
        this.logger.warn(
          `Redis visitor tracking failed: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    const now = new Date();
    if (!alreadyPersisted) {
      await this.prisma.visitor.upsert({
        where: { ip },
        create: { ip, lastSeen: now },
        update: { lastSeen: now },
      });

      await this.prisma.visitorVisit.upsert({
        where: { ip_visit_date: { ip, visit_date: today } },
        create: {
          ip,
          visit_date: today,
          device_type: deviceType,
          first_seen: now,
          last_seen: now,
        },
        update: { device_type: deviceType, last_seen: now },
      });

      if (client) {
        try {
          await client.set(`visitor:db-seen:${ip}:${today}`, "1", {
            EX: 48 * 60 * 60,
          });
        } catch (e) {
          this.logger.warn(
            `Redis visitor persistence marker failed: ${e instanceof Error ? e.message : String(e)}`,
          );
        }
      }
    } else {
      // Keep last_seen up to date for online DB fallback
      this.prisma.visitorVisit
        .updateMany({
          where: { ip, visit_date: today },
          data: { last_seen: now, device_type: deviceType },
        })
        .catch(() => {});
    }
  }
}
