import { Injectable, Inject, Logger } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { REDIS_CLIENT } from "src/redis/redis.module";
import { RedisClientType } from "redis";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { Attribute } from "src/@types/attribute.type";
import { GoogleAnalyticsService } from "../analytics/google-analytics.service";

dayjs.extend(utc);
dayjs.extend(timezone);

interface OrderChartItem {
  created_at: Date;
  status: OrderStatus;
}

interface OrderStatGroupBy {
  status: OrderStatus;
  _count: { id: number };
}

type DeviceBreakdown = { mobile: number; desktop: number; tab: number };

const ONLINE_WINDOW_MS = 5 * 60 * 1000; // 5-minute "online" window

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);
  constructor(
    private prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType | null,
    private readonly googleAnalyticsService: GoogleAnalyticsService,
  ) {}

  /**
   * 🟢 Device-wise "Online Now" count.
   * Reads from the `visitor:online:<device>` sorted sets written by
   * VisitorMiddleware (score = last-seen timestamp in ms). Stale entries
   * (older than ONLINE_WINDOW_MS) are trimmed before counting.
   * If Redis has no data or is cold, seamlessly falls back to active visitors
   * in the database whose last_seen timestamp is within ONLINE_WINDOW_MS.
   */
  private async getOnlineByDevice(): Promise<DeviceBreakdown> {
    const result: DeviceBreakdown = { mobile: 0, desktop: 0, tab: 0 };
    const client = this.redis?.isOpen ? this.redis : null;
    const cutoffMs = Date.now() - ONLINE_WINDOW_MS;

    if (client) {
      try {
        for (const type of ["mobile", "desktop", "tab"] as const) {
          const key = `visitor:online:${type}`;
          await client.zRemRangeByScore(key, 0, cutoffMs);
          result[type] = await client.zCard(key);
        }
        if (result.mobile > 0 || result.desktop > 0 || result.tab > 0) {
          return result;
        }
      } catch (e) {
        this.logger.warn(
          `Online-by-device Redis fetch error: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    // Database fallback: check visitor_visits for visitors active in the last 5 minutes
    try {
      const cutoffDate = new Date(Date.now() - ONLINE_WINDOW_MS);
      const activeVisits = await this.prisma.visitorVisit.groupBy({
        by: ["device_type"],
        where: {
          last_seen: { gte: cutoffDate },
        },
        _count: { ip: true },
      });

      for (const row of activeVisits) {
        const dt = row.device_type as keyof DeviceBreakdown;
        if (dt in result) {
          result[dt] = Math.max(result[dt], row._count.ip);
        }
      }
    } catch (e) {
      this.logger.warn(
        `Online-by-device DB fallback error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    return result;
  }

  /**
   *  Main Dashboard Analytics
   *  Includes: Overview (Traffic + Sales), Order Lifecycle, Sales by Category, and Performance Charts
   */
  async getAdminAnalytics(
    filter: string = "month",
    customDate?: string,
    startDate?: string,
    endDate?: string,
  ) {
    try {
      const nowDhaka = dayjs().tz("Asia/Dhaka");
      const todayStr = nowDhaka.format("YYYY-MM-DD");
      const referenceDate = customDate
        ? dayjs(customDate).tz("Asia/Dhaka")
        : nowDhaka;
      const rawFilter = (filter || "month").toLowerCase().replace(/\s+/g, "");

      let dateFilter: Prisma.OrdersWhereInput = {};
      let visitorDateFilter: Prisma.VisitorVisitWhereInput = {};
      let visitorStartDate: string | undefined;
      let visitorEndDate: string | undefined;

      let filterStartDate: Date | undefined;
      let filterEndDate: Date | undefined;

      // 1. Determine Date Range for DB Query
      if (rawFilter !== "all" && rawFilter !== "alltime") {
        if (rawFilter === "custom") {
          const s = startDate || customDate;
          const e = endDate || customDate || startDate;
          const startDayjs = dayjs(s).tz("Asia/Dhaka").startOf("day");
          const endDayjs = dayjs(e).tz("Asia/Dhaka").endOf("day");
          filterStartDate = startDayjs.toDate();
          filterEndDate = endDayjs.toDate();
          visitorStartDate = startDayjs.format("YYYY-MM-DD");
          visitorEndDate = endDayjs.format("YYYY-MM-DD");
        } else if (rawFilter === "day") {
          const d = customDate ? dayjs(customDate).tz("Asia/Dhaka") : nowDhaka;
          filterStartDate = d.startOf("day").toDate();
          filterEndDate = d.endOf("day").toDate();
          visitorStartDate = d.startOf("day").format("YYYY-MM-DD");
          visitorEndDate = d.endOf("day").format("YYYY-MM-DD");
        } else if (rawFilter === "year") {
          const y = customDate ? dayjs(customDate).tz("Asia/Dhaka") : nowDhaka;
          filterStartDate = y.startOf("year").toDate();
          filterEndDate = y.endOf("year").toDate();
          visitorStartDate = y.startOf("year").format("YYYY-MM-DD");
          visitorEndDate = y.endOf("year").format("YYYY-MM-DD");
        } else {
          // Month
          const m = customDate ? dayjs(customDate).tz("Asia/Dhaka") : nowDhaka;
          filterStartDate = m.startOf("month").toDate();
          filterEndDate = m.endOf("month").toDate();
          visitorStartDate = m.startOf("month").format("YYYY-MM-DD");
          visitorEndDate = m.endOf("month").format("YYYY-MM-DD");
        }

        dateFilter = {
          created_at: { gte: filterStartDate, lte: filterEndDate },
        };
        visitorDateFilter = {
          visit_date: { gte: visitorStartDate, lte: visitorEndDate },
        };
      }

      return await this.prisma.$transaction(async (tx) => {
        // --- 🚀 SECTION 1: TRAFFIC ANALYTICS (Redis + GA4 + DB Fallback) ---
        // 🟢 Online Now — device-wise
        let onlineByDevice = await this.getOnlineByDevice();
        let onlineNow =
          onlineByDevice.mobile + onlineByDevice.desktop + onlineByDevice.tab;

        const distinctVisitorRows = await tx.$queryRaw<{ count: bigint }[]>(
          visitorStartDate && visitorEndDate
            ? Prisma.sql`
                SELECT COUNT(DISTINCT "ip")::bigint AS count
                FROM "visitor_visits"
                WHERE "visit_date" >= ${visitorStartDate}
                  AND "visit_date" <= ${visitorEndDate}
              `
            : Prisma.sql`
                SELECT COUNT(DISTINCT "ip")::bigint AS count
                FROM "visitor_visits"
              `,
        );
        let periodVisitors = Number(distinctVisitorRows[0]?.count ?? 0);
        let periodVisits = await tx.visitorVisit.count({
          where: visitorDateFilter,
        });

        // 🌟 Enrich with Google Analytics 4 accurate live/historical data
        try {
          const gaStartDate =
            rawFilter === "day" || rawFilter === "custom"
              ? visitorStartDate || "today"
              : rawFilter === "month"
                ? visitorStartDate ||
                  referenceDate.startOf("month").format("YYYY-MM-DD")
                : rawFilter === "year"
                  ? visitorStartDate ||
                    referenceDate.startOf("year").format("YYYY-MM-DD")
                  : "2020-01-01";
          const gaEndDate = visitorEndDate || "today";

          const [gaRealtimeRes, gaDevicesRes, gaStatsRes] =
            await Promise.allSettled([
              this.googleAnalyticsService.getRealtimeActiveUsers(),
              this.googleAnalyticsService.getRealtimeDeviceBreakdown(),
              this.googleAnalyticsService.getTrafficSummary(
                gaStartDate,
                gaEndDate,
              ),
            ]);

          if (gaRealtimeRes.status === "fulfilled") {
            const gaRealtime = gaRealtimeRes.value;
            if (gaRealtime > 0 || this.googleAnalyticsService.isConfigured()) {
              onlineNow = gaRealtime;
            }
          }

          if (gaDevicesRes.status === "fulfilled") {
            const gaDevices = gaDevicesRes.value;
            if (
              gaDevices.mobile > 0 ||
              gaDevices.desktop > 0 ||
              gaDevices.tab > 0
            ) {
              onlineByDevice = gaDevices;
            }
          }

          if (
            gaStatsRes.status === "fulfilled" &&
            gaStatsRes.value &&
            gaStatsRes.value.activeUsers > 0
          ) {
            periodVisitors = gaStatsRes.value.activeUsers;
            periodVisits = gaStatsRes.value.totalVisitors;
          } else if (rawFilter === "day" || visitorStartDate === todayStr) {
            let redisToday = 0;
            if (this.redis?.isOpen) {
              try {
                redisToday = await this.redis.pfCount(
                  `visitor:daily:${todayStr}`,
                );
              } catch (e) {
                console.log(e);
              }
            }
            periodVisitors = Math.max(periodVisitors, redisToday, onlineNow);
            periodVisits = Math.max(periodVisits, periodVisitors);
          }
        } catch (gaErr) {
          this.logger.warn(
            `GA4 enrichment error: ${gaErr instanceof Error ? gaErr.message : String(gaErr)}`,
          );
        }

        // --- SECTION 2: SALES & INVENTORY OVERVIEW ---
        const totalProducts = await tx.products.count();

        // Retrieve orders in date filter for accurate financial status computation
        const ordersForOverview = await tx.orders.findMany({
          where: dateFilter,
          select: {
            status: true,
            payment_status: true,
            total_amount_due: true,
            advance_amount: true,
            shipping_fee: true,
          },
        });

        const activeStatuses = new Set<OrderStatus>([
          OrderStatus.PENDING,
          OrderStatus.CONFIRMED,
          OrderStatus.ON_HOLD,
          OrderStatus.READY_TO_DELIVER,
          OrderStatus.SHIFT_TO_COURIER,
          OrderStatus.PAID_RETURNED,
          OrderStatus.DELIVERED,
        ]);

        const excludedStatuses = new Set<OrderStatus>([
          OrderStatus.CANCELED,
          OrderStatus.RETURNED,
          OrderStatus.RETURN_RECEIVED,
          OrderStatus.REFUNDED,
        ]);

        let calculatedTotalOrders = 0;
        let calculatedTotalAmount = 0; // Total Amount: full order value INCLUDING shipping charge
        let calculatedTotalOrderValue = 0; // Total Order Value: ACTUAL product value EXCLUDING shipping charge
        let calculatedTotalShipping = 0;
        let calculatedPendingAmount = 0;

        for (const o of ordersForOverview) {
          // If refund, return, return received, cancel: exclude completely from total orders, total amount, and pending amount
          if (
            excludedStatuses.has(o.status) ||
            o.payment_status === PaymentStatus.REFUNDED
          ) {
            continue;
          }

          if (activeStatuses.has(o.status)) {
            calculatedTotalOrders += 1;

            const shippingFee = Number(o.shipping_fee || 0);
            calculatedTotalShipping += shippingFee;

            const fullOrderValue =
              Number(o.total_amount_due) + Number(o.advance_amount);

            // Total Amount (shipping charge soho):
            calculatedTotalAmount += fullOrderValue;

            // Total Order Value (actual order value - shipping cost bad jabe):
            const actualOrderValue = Math.max(0, fullOrderValue - shippingFee);
            calculatedTotalOrderValue += actualOrderValue;

            // Pending amount: remaining due only if not paid
            if (o.payment_status !== PaymentStatus.PAID) {
              calculatedPendingAmount += Number(o.total_amount_due) || 0;
            }
          }
        }

        const gmv = calculatedTotalAmount;
        const avgOrder =
          calculatedTotalOrders > 0
            ? Math.round(gmv / calculatedTotalOrders)
            : 0;

        const orderStats = (await tx.orders.groupBy({
          by: ["status"],
          where: dateFilter,
          _count: { id: true },
        })) as unknown as OrderStatGroupBy[];

        const orderSources = await tx.orders.groupBy({
          by: ["source"],
          where: dateFilter,
          _count: { id: true },
        });
        const orderOrigin = orderSources.map((s) => ({
          source: s.source || "direct",
          count: s._count.id,
        }));

        const isCustom = rawFilter === "custom";
        const customDiffDays =
          visitorStartDate && visitorEndDate
            ? dayjs(visitorEndDate).diff(dayjs(visitorStartDate), "day") + 1
            : 0;

        const isSingleDay =
          rawFilter === "day" ||
          (isCustom && visitorStartDate && visitorStartDate === visitorEndDate);

        const deviceViews: {
          date: string;
          timeRange?: string;
          granularity?: string;
          mobile: number;
          desktop: number;
          tab: number;
        }[] = [];

        if (isSingleDay) {
          const targetDate = visitorStartDate || todayStr;
          const formatHour12 = (h: number) => {
            const period = h >= 12 ? "PM" : "AM";
            const h12 = h % 12 === 0 ? 12 : h % 12;
            return `${h12.toString().padStart(2, "0")}:00 ${period}`;
          };

          const hourlySlots = Array.from({ length: 24 }, (_, i) => {
            const hStr = i.toString().padStart(2, "0");
            const startStr = formatHour12(i);
            const endStr = formatHour12((i + 1) % 24);
            return {
              date: hStr,
              timeRange: `${startStr} - ${endStr}`,
              granularity: "hour",
              mobile: 0,
              desktop: 0,
              tab: 0,
            };
          });

          // 1. Group DB visits by hour (in Asia/Dhaka timezone)
          try {
            const dbDayVisits = await tx.visitorVisit.findMany({
              where: { visit_date: targetDate },
              select: { device_type: true, first_seen: true },
            });
            dbDayVisits.forEach((visit) => {
              const hour = dayjs(visit.first_seen).tz("Asia/Dhaka").hour();
              if (hour >= 0 && hour < 24) {
                const dev = visit.device_type?.toLowerCase();
                if (dev === "mobile") hourlySlots[hour].mobile += 1;
                else if (dev === "desktop") hourlySlots[hour].desktop += 1;
                else if (dev === "tab" || dev === "tablet")
                  hourlySlots[hour].tab += 1;
              }
            });
          } catch (dbErr) {
            this.logger.warn(`Single day DB visitor visits error: ${dbErr}`);
          }

          // 2. Fetch and merge GA4 hourly data
          try {
            const gaHourMap =
              await this.googleAnalyticsService.getDeviceBreakdownByHour(
                targetDate,
              );
            if (gaHourMap.size > 0) {
              gaHourMap.forEach((stats, hour) => {
                if (hour >= 0 && hour < 24) {
                  hourlySlots[hour].mobile = Math.max(
                    hourlySlots[hour].mobile,
                    stats.mobile,
                  );
                  hourlySlots[hour].desktop = Math.max(
                    hourlySlots[hour].desktop,
                    stats.desktop,
                  );
                  hourlySlots[hour].tab = Math.max(
                    hourlySlots[hour].tab,
                    stats.tab,
                  );
                }
              });
            }
          } catch (gaErr) {
            this.logger.warn(
              `Single day GA4 hourly device views error: ${gaErr}`,
            );
          }

          deviceViews.push(...hourlySlots);
        } else {
          const deviceGroups = await tx.visitorVisit.groupBy({
            by: ["visit_date", "device_type"],
            where: visitorDateFilter,
            _count: { _all: true },
            orderBy: { visit_date: "asc" },
          });

          const firstRecordedDate = deviceGroups[0]?.visit_date;

          const isAllTime = rawFilter === "all" || rawFilter === "alltime";

          // Group by YEAR if all-time, or custom range is > 366 days (e.g. 2018-2026)
          const useYearlyDeviceBuckets =
            (isCustom && customDiffDays > 366) || isAllTime;

          // Group by MONTH if year filter, or custom between 32 and 366 days
          const useMonthlyDeviceBuckets =
            !useYearlyDeviceBuckets &&
            (rawFilter === "year" || (isCustom && customDiffDays > 31));

          const deviceCountByPeriod = new Map<
            string,
            { mobile: number; desktop: number; tab: number }
          >();

          deviceGroups.forEach((group) => {
            const periodKey = useYearlyDeviceBuckets
              ? group.visit_date.slice(0, 4) // e.g. "2018"
              : useMonthlyDeviceBuckets
                ? group.visit_date.slice(0, 7) // e.g. "2026-10"
                : group.visit_date; // e.g. "2026-10-26"
            const counts = deviceCountByPeriod.get(periodKey) ?? {
              mobile: 0,
              desktop: 0,
              tab: 0,
            };
            if (
              group.device_type === "mobile" ||
              group.device_type === "desktop" ||
              group.device_type === "tab"
            ) {
              counts[group.device_type] += group._count._all;
            }
            deviceCountByPeriod.set(periodKey, counts);
          });

          // Enrich device breakdown with GA4 data
          try {
            const gaDeviceMap =
              await this.googleAnalyticsService.getDeviceBreakdownByDate(
                visitorStartDate || "30daysAgo",
                visitorEndDate || "today",
              );
            if (gaDeviceMap.size > 0) {
              gaDeviceMap.forEach((stats, dateKey) => {
                const periodKey = useYearlyDeviceBuckets
                  ? dateKey.slice(0, 4)
                  : useMonthlyDeviceBuckets
                    ? dateKey.slice(0, 7)
                    : dateKey;
                const existing = deviceCountByPeriod.get(periodKey) ?? {
                  mobile: 0,
                  desktop: 0,
                  tab: 0,
                };
                deviceCountByPeriod.set(periodKey, {
                  mobile: Math.max(existing.mobile, stats.mobile),
                  desktop: Math.max(existing.desktop, stats.desktop),
                  tab: Math.max(existing.tab, stats.tab),
                });
              });
            }
          } catch (devErr) {
            this.logger.warn(`GA4 Device views merge error: ${devErr}`);
          }

          let devicePeriodCursor: dayjs.Dayjs;
          let devicePeriodEnd: dayjs.Dayjs;

          if (useYearlyDeviceBuckets) {
            if (isAllTime) {
              let allTimeStartYear = referenceDate.year();
              if (firstRecordedDate) {
                allTimeStartYear = Math.min(
                  allTimeStartYear,
                  dayjs(firstRecordedDate).year(),
                );
              }
              const earliestOrderRecord = await tx.orders.findFirst({
                select: { created_at: true },
                orderBy: { created_at: "asc" },
              });
              if (earliestOrderRecord?.created_at) {
                allTimeStartYear = Math.min(
                  allTimeStartYear,
                  dayjs(earliestOrderRecord.created_at).year(),
                );
              }
              // If database data only spans current year, show at least last 5 years (e.g. 2022 to 2026) so the user gets a dynamic annual view!
              if (allTimeStartYear === referenceDate.year()) {
                allTimeStartYear = referenceDate.year() - 4;
              }

              devicePeriodCursor = referenceDate
                .year(allTimeStartYear)
                .startOf("year");
              devicePeriodEnd = referenceDate.startOf("year");
            } else {
              devicePeriodCursor = visitorStartDate
                ? dayjs(visitorStartDate).startOf("year")
                : firstRecordedDate
                  ? dayjs(firstRecordedDate).startOf("year")
                  : referenceDate.startOf("year");
              devicePeriodEnd = visitorEndDate
                ? dayjs(visitorEndDate).startOf("year")
                : referenceDate.startOf("year");
            }
          } else if (useMonthlyDeviceBuckets) {
            if (rawFilter === "year") {
              devicePeriodCursor = referenceDate.startOf("year");
              devicePeriodEnd = referenceDate.startOf("month");
            } else {
              devicePeriodCursor = visitorStartDate
                ? dayjs(visitorStartDate).startOf("month")
                : referenceDate.startOf("month");
              devicePeriodEnd = visitorEndDate
                ? dayjs(visitorEndDate).startOf("month")
                : referenceDate.startOf("month");
            }
          } else {
            devicePeriodCursor = visitorStartDate
              ? dayjs(visitorStartDate)
              : referenceDate.startOf("day");
            devicePeriodEnd = visitorEndDate
              ? dayjs(visitorEndDate)
              : referenceDate.startOf("day");
          }

          while (
            useYearlyDeviceBuckets
              ? devicePeriodCursor.isBefore(devicePeriodEnd, "year") ||
                devicePeriodCursor.isSame(devicePeriodEnd, "year")
              : useMonthlyDeviceBuckets
                ? devicePeriodCursor.isBefore(devicePeriodEnd, "month") ||
                  devicePeriodCursor.isSame(devicePeriodEnd, "month")
                : devicePeriodCursor.isBefore(devicePeriodEnd, "day") ||
                  devicePeriodCursor.isSame(devicePeriodEnd, "day")
          ) {
            const date = useYearlyDeviceBuckets
              ? devicePeriodCursor.format("YYYY")
              : useMonthlyDeviceBuckets
                ? devicePeriodCursor.format("YYYY-MM-01")
                : devicePeriodCursor.format("YYYY-MM-DD");
            const periodKey = useYearlyDeviceBuckets
              ? date
              : useMonthlyDeviceBuckets
                ? devicePeriodCursor.format("YYYY-MM")
                : date;
            const granularity = useYearlyDeviceBuckets
              ? "year"
              : useMonthlyDeviceBuckets
                ? "month"
                : "day";

            deviceViews.push({
              date,
              granularity,
              ...(deviceCountByPeriod.get(periodKey) ?? {
                mobile: 0,
                desktop: 0,
                tab: 0,
              }),
            });

            devicePeriodCursor = useYearlyDeviceBuckets
              ? devicePeriodCursor.add(1, "year")
              : useMonthlyDeviceBuckets
                ? devicePeriodCursor.add(1, "month")
                : devicePeriodCursor.add(1, "day");
          }
        }

        const chartOrders = (await tx.orders.findMany({
          where: dateFilter,
          select: { created_at: true, status: true },
        })) as OrderChartItem[];

        const activeOrderFilter: Prisma.OrdersWhereInput = {
          ...dateFilter,
          status: { in: Array.from(activeStatuses) },
        };

        const bestSellers = await this.getVariantWiseBestSellers(
          tx,
          activeOrderFilter,
          6,
        );

        // --- SECTION 3: CATEGORY PIE CHART LOGIC ---
        const itemsWithCategories = await tx.orderItems.findMany({
          where: { order: activeOrderFilter },
          select: {
            quantity: true,
            product: { select: { category: { select: { name: true } } } },
          },
        });

        const catMap: Record<string, number> = {};
        itemsWithCategories.forEach((item) => {
          const catName = item.product?.category?.name || "Uncategorized";
          catMap[catName] = (catMap[catName] || 0) + item.quantity;
        });

        const totalQuantitySold = itemsWithCategories.reduce(
          (sum, item) => sum + item.quantity,
          0,
        );
        const categorySales = Object.entries(catMap)
          .map(([name, value]) => ({
            name,
            value:
              totalQuantitySold > 0
                ? Math.round((value / totalQuantitySold) * 100)
                : 0,
          }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 5);

        return {
          overview: {
            totalProducts,
            totalOrders: calculatedTotalOrders,
            totalRevenue: calculatedTotalAmount, // Total Amount (shipping charge soho)
            totalAmount: calculatedTotalAmount,
            totalOrderValue: calculatedTotalOrderValue, // Total Order Value (shipping cost bad jabe)
            totalShippingCharge: calculatedTotalShipping,
            pendingAmount: calculatedPendingAmount,
            gmv,
            avgOrder,
            onlineNow,
            onlineByDevice, // 🟢 { mobile, desktop, tab } — right-now breakdown
            todayVisitors: periodVisitors,
            totalVisitors: periodVisits,
            uniqueVisitors: periodVisitors,
            periodVisits: periodVisits,
          },
          orderLifecycle: this.mapOrderStats(orderStats),
          categorySales,
          orderOrigin,
          deviceViews,
          charts: {
            performance: this.formatChartData(
              chartOrders,
              rawFilter,
              referenceDate,
              startDate || customDate,
              endDate || customDate,
            ),
          },
          tables: { bestSellers },
        };
      });
    } catch (error) {
      this.logger.error(error);
      throw error;
    }
  }

  /**
   * 📊 Performance Chart Logic: Day (Hourly), Month (Daily), Year (Monthly)
   */
  private formatChartData(
    orders: OrderChartItem[],
    filter: string,
    refDate: dayjs.Dayjs,
    customStart?: string,
    customEnd?: string,
  ) {
    const data: {
      label: string;
      placed: number;
      delivered: number;
      canceled: number;
    }[] = [];

    const normFilter = filter.toLowerCase().replace(/\s+/g, "");

    if (normFilter === "day") {
      for (let i = 0; i < 24; i++) {
        const label = i.toString().padStart(2, "0");
        const match = orders.filter(
          (o) => dayjs(o.created_at).tz("Asia/Dhaka").hour() === i,
        );
        data.push({
          label,
          placed: match.length,
          delivered: match.filter((m) => String(m.status) === "DELIVERED")
            .length,
          canceled: match.filter((m) => String(m.status) === "CANCELED").length,
        });
      }
    } else if (normFilter === "custom") {
      const sDay = dayjs(customStart || refDate).tz("Asia/Dhaka");
      const eDay = dayjs(customEnd || customStart || refDate).tz("Asia/Dhaka");
      const diffDays = eDay.diff(sDay, "day");

      if (diffDays <= 0) {
        for (let i = 0; i < 24; i++) {
          const label = i.toString().padStart(2, "0");
          const match = orders.filter(
            (o) => dayjs(o.created_at).tz("Asia/Dhaka").hour() === i,
          );
          data.push({
            label,
            placed: match.length,
            delivered: match.filter((m) => String(m.status) === "DELIVERED")
              .length,
            canceled: match.filter((m) => String(m.status) === "CANCELED")
              .length,
          });
        }
      } else if (diffDays <= 31) {
        let cursor = sDay.startOf("day");
        const limitCursor = eDay.endOf("day");
        while (
          cursor.isBefore(limitCursor, "day") ||
          cursor.isSame(limitCursor, "day")
        ) {
          const label = cursor.format("MMM D");
          const curDateStr = cursor.format("YYYY-MM-DD");
          const match = orders.filter(
            (o) =>
              dayjs(o.created_at).tz("Asia/Dhaka").format("YYYY-MM-DD") ===
              curDateStr,
          );
          data.push({
            label,
            placed: match.length,
            delivered: match.filter((m) => String(m.status) === "DELIVERED")
              .length,
            canceled: match.filter((m) => String(m.status) === "CANCELED")
              .length,
          });
          cursor = cursor.add(1, "day");
        }
      } else if (diffDays <= 366) {
        // Multi-month range (32 to 366 days): Group by month
        let cursor = sDay.startOf("month");
        const limitCursor = eDay.endOf("month");
        while (
          cursor.isBefore(limitCursor, "month") ||
          cursor.isSame(limitCursor, "month")
        ) {
          const label = cursor.format("MMM YY");
          const curMonthStr = cursor.format("YYYY-MM");
          const match = orders.filter(
            (o) =>
              dayjs(o.created_at).tz("Asia/Dhaka").format("YYYY-MM") ===
              curMonthStr,
          );
          data.push({
            label,
            placed: match.length,
            delivered: match.filter((m) => String(m.status) === "DELIVERED")
              .length,
            canceled: match.filter((m) => String(m.status) === "CANCELED")
              .length,
          });
          cursor = cursor.add(1, "month");
        }
      } else {
        // Multi-year range (> 366 days, e.g. 2018-2026): Group by YEAR!
        let cursor = sDay.startOf("year");
        const limitCursor = eDay.endOf("year");
        while (
          cursor.isBefore(limitCursor, "year") ||
          cursor.isSame(limitCursor, "year")
        ) {
          const label = cursor.format("YYYY");
          const curYearStr = cursor.format("YYYY");
          const match = orders.filter(
            (o) =>
              dayjs(o.created_at).tz("Asia/Dhaka").format("YYYY") ===
              curYearStr,
          );
          data.push({
            label,
            placed: match.length,
            delivered: match.filter((m) => String(m.status) === "DELIVERED")
              .length,
            canceled: match.filter((m) => String(m.status) === "CANCELED")
              .length,
          });
          cursor = cursor.add(1, "year");
        }
      }
    } else if (normFilter === "all" || normFilter === "alltime") {
      let startYear = refDate.year();
      if (orders.length > 0) {
        const sorted = [...orders].sort(
          (a, b) =>
            dayjs(a.created_at).valueOf() - dayjs(b.created_at).valueOf(),
        );
        startYear = Math.min(startYear, dayjs(sorted[0].created_at).year());
      }
      if (startYear === refDate.year()) {
        startYear = refDate.year() - 4;
      }
      const endYear = refDate.year();
      for (let y = startYear; y <= endYear; y++) {
        const curYearStr = String(y);
        const match = orders.filter(
          (o) =>
            dayjs(o.created_at).tz("Asia/Dhaka").format("YYYY") === curYearStr,
        );
        data.push({
          label: curYearStr,
          placed: match.length,
          delivered: match.filter((m) => String(m.status) === "DELIVERED")
            .length,
          canceled: match.filter((m) => String(m.status) === "CANCELED").length,
        });
      }
    } else if (normFilter === "year") {
      for (let i = 0; i < 12; i++) {
        const label = refDate.startOf("year").month(i).format("MMM");
        const match = orders.filter(
          (o) => dayjs(o.created_at).tz("Asia/Dhaka").month() === i,
        );
        data.push({
          label,
          placed: match.length,
          delivered: match.filter((m) => String(m.status) === "DELIVERED")
            .length,
          canceled: match.filter((m) => String(m.status) === "CANCELED").length,
        });
      }
    } else {
      const days = refDate.daysInMonth();
      for (let i = 1; i <= days; i++) {
        const match = orders.filter((o) => {
          const dhakaDate = dayjs(o.created_at).tz("Asia/Dhaka");
          return (
            dhakaDate.date() === i && dhakaDate.month() === refDate.month()
          );
        });
        data.push({
          label: i.toString(),
          placed: match.length,
          delivered: match.filter((m) => String(m.status) === "DELIVERED")
            .length,
          canceled: match.filter((m) => String(m.status) === "CANCELED").length,
        });
      }
    }
    return data;
  }

  /**
   * 🏆 Best Sellers (Variant Level)
   */
  private async getVariantWiseBestSellers(
    tx: Prisma.TransactionClient,
    dateFilter: Prisma.OrdersWhereInput,
    limit: number,
  ) {
    const grouped = await tx.orderItems.groupBy({
      by: ["product_id", "variant_id"],
      where: { order: dateFilter },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: limit,
    });

    return await Promise.all(
      grouped
        .filter((item) => item.product_id !== null)
        .map(async (item) => {
          const product = await tx.products.findUnique({
            where: { id: item.product_id! },
            select: {
              name: true,
              sell_price: true,
              quantity: true,
              images: true,
            },
          });

          let name = product?.name || "Unknown";
          let image = (product?.images as string[])?.[0] || null;
          let price = product?.sell_price || 0;
          let stock = product?.quantity || 0;

          if (item.variant_id) {
            const variant = await tx.productVariants.findUnique({
              where: { id: item.variant_id },
            });
            if (variant) {
              const variantLabel = (
                variant.attributes as unknown as Attribute[]
              )
                ?.map((a) => a.value)
                .join(" / ");
              name = `${product?.name} (${variantLabel || "Standard"})`;
              // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
              image = (variant.images as string[])?.[0] || image;
              price = variant.price;
              stock = variant.stock;
            }
          }
          return {
            name,
            image,
            totalOrder: item._sum.quantity || 0,
            status: stock > 0 ? "Stock" : "Stock out",
            price,
          };
        }),
    );
  }

  /**
   * 📈 Lifecycle Status Normalization
   */
  private mapOrderStats(stats: OrderStatGroupBy[]) {
    const res: Record<string, number> = {
      PENDING: 0,
      ON_HOLD: 0,
      CONFIRMED: 0,
      READY_TO_DELIVER: 0,
      SHIFT_TO_COURIER: 0,
      DELIVERED: 0,
      RETURNED: 0,
      PAID_RETURNED: 0,
      REFUNDED: 0,
      RETURN_RECEIVED: 0,
      CANCELED: 0,
    };
    stats.forEach((s) => {
      if (s.status in res) res[s.status] = s._count.id;
    });
    return res;
  }

  /**
   * 🌐 Storefront Visitor Stats
   * Public endpoint — reads from Redis with database fallback.
   * Returns: onlineNow, onlineByDevice, todayVisitors, totalVisitors
   */
  async getStorefrontVisitorStats() {
    const todayStr = dayjs().tz("Asia/Dhaka").format("YYYY-MM-DD");
    let todayVisitors = 0;
    let totalVisitors = 0;

    const client = this.redis?.isOpen ? this.redis : null;

    // 🟢 Online Now — device-wise (Redis sorted set with DB fallback)
    let onlineByDevice = await this.getOnlineByDevice();
    let onlineNow =
      onlineByDevice.mobile + onlineByDevice.desktop + onlineByDevice.tab;

    try {
      const [gaOnlineRes, gaDevicesRes, gaTodayRes] = await Promise.allSettled([
        this.googleAnalyticsService.getRealtimeActiveUsers(),
        this.googleAnalyticsService.getRealtimeDeviceBreakdown(),
        this.googleAnalyticsService.getTrafficSummary("today", "today"),
      ]);

      if (gaOnlineRes.status === "fulfilled") {
        const gaOnline = gaOnlineRes.value;
        if (gaOnline > 0 || this.googleAnalyticsService.isConfigured()) {
          onlineNow = gaOnline;
        }
      }

      if (gaDevicesRes.status === "fulfilled") {
        const gaDevices = gaDevicesRes.value;
        if (
          gaDevices.mobile > 0 ||
          gaDevices.desktop > 0 ||
          gaDevices.tab > 0
        ) {
          onlineByDevice = gaDevices;
        }
      }

      if (
        gaTodayRes.status === "fulfilled" &&
        gaTodayRes.value &&
        gaTodayRes.value.activeUsers > 0
      ) {
        todayVisitors = gaTodayRes.value.activeUsers;
        totalVisitors = gaTodayRes.value.totalVisitors;
      }
    } catch (e) {
      this.logger.warn(`Storefront GA fetch warning: ${e}`);
    }

    try {
      if (client && todayVisitors <= 0) {
        todayVisitors = await client.pfCount(`visitor:daily:${todayStr}`);

        const rawTotal = await client.get("visitor:total_count");
        totalVisitors = rawTotal ? parseInt(rawTotal, 10) || 0 : 0;
      }
    } catch (e) {
      this.logger.warn(
        `Storefront visitor stats error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    // Actual Database fallback if Redis returns zero or is not populated yet
    if (todayVisitors <= 0) {
      try {
        const todayRows = await this.prisma.$queryRaw<{ count: bigint }[]>(
          Prisma.sql`
            SELECT COUNT(DISTINCT "ip")::bigint AS count
            FROM "visitor_visits"
            WHERE "visit_date" = ${todayStr}
          `,
        );
        todayVisitors = Number(todayRows[0]?.count ?? 0);
      } catch (e) {
        this.logger.warn(
          `DB today visitors fallback error: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    if (totalVisitors <= 0) {
      try {
        const totalRows = await this.prisma.$queryRaw<{ count: bigint }[]>(
          Prisma.sql`
            SELECT COUNT(DISTINCT "ip")::bigint AS count
            FROM "visitor_visits"
          `,
        );
        totalVisitors = Number(totalRows[0]?.count ?? 0);
      } catch (e) {
        this.logger.warn(
          `DB total visitors fallback error: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    if (onlineNow > 0 && todayVisitors < onlineNow) {
      todayVisitors = onlineNow;
    }
    if (todayVisitors > 0 && totalVisitors < todayVisitors) {
      totalVisitors = todayVisitors;
    }

    return {
      onlineNow,
      onlineByDevice, // 🟢 { mobile, desktop, tab }
      todayVisitors,
      totalVisitors,
    };
  }

  /**
   * 📋 Paginated Sell Report (Best Sellers + Remaining)
   */
  async getPaginatedSellsReport(
    page: number = 1,
    limit: number = 10,
    filter?: string,
    customDate?: string,
    startDate?: string,
    endDate?: string,
  ) {
    let dateFilter: Prisma.OrdersWhereInput = {};
    const rawFilter = (filter || "").toLowerCase().replace(/\s+/g, "");

    if (rawFilter && rawFilter !== "all" && rawFilter !== "alltime") {
      const nowDhaka = dayjs().tz("Asia/Dhaka");
      if (rawFilter === "custom") {
        const s = startDate || customDate;
        const e = endDate || customDate || startDate;
        dateFilter = {
          created_at: {
            gte: dayjs(s).tz("Asia/Dhaka").startOf("day").toDate(),
            lte: dayjs(e).tz("Asia/Dhaka").endOf("day").toDate(),
          },
        };
      } else if (rawFilter === "day") {
        const d = customDate ? dayjs(customDate).tz("Asia/Dhaka") : nowDhaka;
        dateFilter = {
          created_at: {
            gte: d.startOf("day").toDate(),
            lte: d.endOf("day").toDate(),
          },
        };
      } else if (rawFilter === "year") {
        const y = customDate ? dayjs(customDate).tz("Asia/Dhaka") : nowDhaka;
        dateFilter = {
          created_at: {
            gte: y.startOf("year").toDate(),
            lte: y.endOf("year").toDate(),
          },
        };
      } else if (rawFilter === "month") {
        const m = customDate ? dayjs(customDate).tz("Asia/Dhaka") : nowDhaka;
        dateFilter = {
          created_at: {
            gte: m.startOf("month").toDate(),
            lte: m.endOf("month").toDate(),
          },
        };
      }
    }

    const skip = (page - 1) * limit;
    const total = await this.prisma.products.count();
    const products = await this.prisma.products.findMany({
      skip,
      take: limit,
      orderBy: { quantity: "desc" },
    });

    const report = await Promise.all(
      products.map(async (p) => {
        const itemStats = await this.prisma.orderItems.findMany({
          where: {
            product_id: p.id,
            ...(Object.keys(dateFilter).length > 0
              ? { order: dateFilter }
              : {}),
          },
          select: { order: { select: { status: true } }, quantity: true },
        });
        return {
          id: p.id,
          name: p.name,
          image: (p.images as string[])?.[0] || null,
          stock: p.quantity,
          total: itemStats.reduce((sum, i) => sum + i.quantity, 0),
          confirmed: itemStats.filter(
            (i) => i.order.status === OrderStatus.CONFIRMED,
          ).length,
          delivered: itemStats.filter(
            (i) => i.order.status === OrderStatus.DELIVERED,
          ).length,
          returned: itemStats.filter(
            (i) => i.order.status === OrderStatus.RETURNED,
          ).length,
        };
      }),
    );
    return {
      data: report.sort((a, b) => b.total - a.total),
      meta: { total, page, lastPage: Math.ceil(total / limit) },
    };
  }
}
