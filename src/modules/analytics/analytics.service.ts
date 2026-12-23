import { BadRequestException, Injectable } from "@nestjs/common";
import { OrderStatus, PaymentMethod, Prisma } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";
import { AnalyticsQueryDto } from "./dto/analytics-query.dto";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const RETURN_STATUSES: OrderStatus[] = [
  OrderStatus.RETURNED,
  OrderStatus.RETURN_RECEIVED,
];
const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.ON_HOLD,
  OrderStatus.CONFIRMED,
  OrderStatus.READY_TO_DELIVER,
  OrderStatus.SHIFT_TO_COURIER,
  OrderStatus.PAID_RETURNED,
  OrderStatus.DELIVERED,
];

interface DateRange {
  start: Date | null;
  end: Date | null;
  startDate: string | null;
  endDate: string | null;
}

export interface VisitorIpSummary {
  ip: string;
  visitDays: number;
  firstSeen: Date;
  lastSeen: Date;
  devices: string[];
}

function getDhakaDateParts(date: Date) {
  return new Date(date.getTime() + DHAKA_OFFSET_MS);
}

function formatDhakaDate(date: Date): string {
  return getDhakaDateParts(date).toISOString().slice(0, 10);
}

function parseDateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException("Dates must use YYYY-MM-DD format.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new BadRequestException(`Invalid date: ${value}`);
  }
  return parsed;
}

function getDhakaDayBounds(startDate: string, endDate: string) {
  const startCalendarDate = parseDateOnly(startDate);
  const endCalendarDate = parseDateOnly(endDate);
  return {
    start: new Date(startCalendarDate.getTime() - DHAKA_OFFSET_MS),
    end: new Date(
      endCalendarDate.getTime() + 24 * 60 * 60 * 1000 - DHAKA_OFFSET_MS - 1,
    ),
  };
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private getDateRange(query: AnalyticsQueryDto): DateRange {
    if (query.filter === "all") {
      return { start: null, end: null, startDate: null, endDate: null };
    }

    if (query.filter === "custom") {
      if (!query.startDate || !query.endDate) {
        throw new BadRequestException(
          "Custom filter requires both startDate and endDate.",
        );
      }

      const startCalendarDate = parseDateOnly(query.startDate);
      const endCalendarDate = parseDateOnly(query.endDate);
      if (startCalendarDate > endCalendarDate) {
        throw new BadRequestException(
          "startDate must be on or before endDate.",
        );
      }

      const start = new Date(startCalendarDate.getTime() - DHAKA_OFFSET_MS);
      const end = new Date(
        endCalendarDate.getTime() + 24 * 60 * 60 * 1000 - DHAKA_OFFSET_MS - 1,
      );
      return {
        start,
        end,
        startDate: query.startDate,
        endDate: query.endDate,
      };
    }

    const shiftedNow = getDhakaDateParts(new Date());
    const year = shiftedNow.getUTCFullYear();
    const month = shiftedNow.getUTCMonth();
    let startCalendar: Date;

    if (query.filter === "day") {
      startCalendar = new Date(Date.UTC(year, month, shiftedNow.getUTCDate()));
    } else if (query.filter === "week") {
      const date = shiftedNow.getUTCDate() - shiftedNow.getUTCDay();
      startCalendar = new Date(Date.UTC(year, month, date));
    } else {
      startCalendar = new Date(Date.UTC(year, month, 1));
    }

    const nextCalendarDay = new Date(
      startCalendar.getTime() + 24 * 60 * 60 * 1000,
    );
    const endCalendar =
      query.filter === "day"
        ? nextCalendarDay
        : query.filter === "week"
          ? new Date(startCalendar.getTime() + 7 * 24 * 60 * 60 * 1000)
          : new Date(Date.UTC(year, month + 1, 1));
    const start = new Date(startCalendar.getTime() - DHAKA_OFFSET_MS);
    const end = new Date(endCalendar.getTime() - DHAKA_OFFSET_MS - 1);

    return {
      start,
      end,
      startDate: formatDhakaDate(start),
      endDate: formatDhakaDate(end),
    };
  }

  async getSummary(query: AnalyticsQueryDto) {
    const range = this.getDateRange(query);
    const dateWhere: Prisma.DateTimeFilter = {};
    if (range.start) dateWhere.gte = range.start;
    if (range.end) dateWhere.lte = range.end;

    const orderWhere: Prisma.OrdersWhereInput =
      Object.keys(dateWhere).length > 0 ? { created_at: dateWhere } : {};
    const leadWhere = range.start || range.end ? { created_at: dateWhere } : {};
    const [
      orderCount,
      statusGroups,
      incompleteCount,
      incompleteAmount,
      gmv,
      activeOrderCount,
      returnedCodOrders,
    ] = await this.prisma.$transaction([
      this.prisma.orders.count({ where: orderWhere }),
      this.prisma.orders.groupBy({
        by: ["status"],
        where: orderWhere,
        orderBy: { status: "asc" },
        _count: { _all: true },
      }),
      this.prisma.incompleteOrder.count({ where: leadWhere }),
      this.prisma.incompleteOrder.aggregate({
        where: leadWhere,
        _sum: { total_amount: true },
      }),
      this.prisma.orders.aggregate({
        where: { ...orderWhere, status: { in: ACTIVE_ORDER_STATUSES } },
        _sum: {
          total_amount_due: true,
          advance_amount: true,
          shipping_fee: true,
        },
      }),
      this.prisma.orders.count({
        where: { ...orderWhere, status: { in: ACTIVE_ORDER_STATUSES } },
      }),
      this.prisma.orders.findMany({
        where: {
          ...orderWhere,
          payment_method: PaymentMethod.COD,
          status: { in: RETURN_STATUSES },
        },
        select: { shipping_fee: true, advance_amount: true },
      }),
    ]);

    const statusCounts = Object.fromEntries(
      Object.values(OrderStatus).map((status) => [status, 0]),
    ) as Record<OrderStatus, number>;
    for (const group of statusGroups) {
      const count =
        typeof group._count === "object" && group._count !== null
          ? (group._count._all ?? 0)
          : 0;
      statusCounts[group.status] = count;
    }

    const demurrageCharges = returnedCodOrders.reduce(
      (sum, order) =>
        sum +
        Math.max(0, Number(order.shipping_fee) - Number(order.advance_amount)),
      0,
    );

    const skip = (query.page - 1) * query.limit;
    const visitorDateClause =
      range.startDate && range.endDate
        ? Prisma.sql`WHERE "visit_date" >= ${range.startDate} AND "visit_date" <= ${range.endDate}`
        : Prisma.empty;
    const [visitorCountRows, paginatedVisitors] =
      await this.prisma.$transaction([
        this.prisma.$queryRaw<{ total: number }[]>(Prisma.sql`
        SELECT COUNT(DISTINCT "ip")::int AS "total"
        FROM "visitor_visits"
        ${visitorDateClause}
      `),
        this.prisma.$queryRaw<VisitorIpSummary[]>(Prisma.sql`
        SELECT
          "ip",
          COUNT(*)::int AS "visitDays",
          MIN("first_seen") AS "firstSeen",
          MAX("last_seen") AS "lastSeen",
          ARRAY_AGG(DISTINCT "device_type") AS "devices"
        FROM "visitor_visits"
        ${visitorDateClause}
        GROUP BY "ip"
        ORDER BY MAX("last_seen") DESC
        LIMIT ${query.limit}
        OFFSET ${skip}
      `),
      ]);
    const visitorCount = visitorCountRows[0]?.total ?? 0;

    const trendsEndDate = range.endDate ?? formatDhakaDate(new Date());
    let trendsStartDate = range.startDate;
    if (!trendsStartDate) {
      if (query.filter === "all") {
        const nowYear = new Date().getFullYear();
        let earliestYear = nowYear - 4;
        const [earliestOrder, earliestVisit] = await Promise.all([
          this.prisma.orders.findFirst({
            select: { created_at: true },
            orderBy: { created_at: "asc" },
          }),
          this.prisma.visitorVisit.findFirst({
            select: { visit_date: true },
            orderBy: { visit_date: "asc" },
          }),
        ]);
        if (earliestOrder?.created_at) {
          earliestYear = Math.min(
            earliestYear,
            new Date(earliestOrder.created_at).getFullYear(),
          );
        }
        if (earliestVisit?.visit_date) {
          const vYear = parseInt(earliestVisit.visit_date.slice(0, 4), 10);
          if (!isNaN(vYear)) earliestYear = Math.min(earliestYear, vYear);
        }
        trendsStartDate = earliestYear + "-01-01";
      } else {
        trendsStartDate = formatDhakaDate(
          new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        );
      }
    }
    const trendBounds = getDhakaDayBounds(trendsStartDate, trendsEndDate);
    const isSingleDay = trendsStartDate === trendsEndDate;
    let dailyTrends: { date: string; orders: number; visitors: number }[] = [];

    if (isSingleDay) {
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
          orders: 0,
          visitors: 0,
        };
      });

      const dayOrders = await this.prisma.orders.findMany({
        where: {
          created_at: { gte: trendBounds.start, lte: trendBounds.end },
          status: { in: ACTIVE_ORDER_STATUSES },
        },
        select: { created_at: true },
      });
      for (const order of dayOrders) {
        const hour = new Date(
          order.created_at.getTime() + DHAKA_OFFSET_MS,
        ).getUTCHours();
        if (hour >= 0 && hour < 24) {
          hourlySlots[hour].orders += 1;
        }
      }

      const dayVisits = await this.prisma.visitorVisit.findMany({
        where: { visit_date: trendsStartDate },
        select: { first_seen: true },
      });
      for (const visit of dayVisits) {
        const hour = new Date(
          visit.first_seen.getTime() + DHAKA_OFFSET_MS,
        ).getUTCHours();
        if (hour >= 0 && hour < 24) {
          hourlySlots[hour].visitors += 1;
        }
      }
      dailyTrends = hourlySlots;
    } else {
      dailyTrends = await this.prisma.$queryRaw<
        { date: string; orders: number; visitors: number }[]
      >(Prisma.sql`
        WITH days AS (
          SELECT generate_series(
            ${trendsStartDate}::date,
            ${trendsEndDate}::date,
            interval '1 day'
          )::date AS day
        ),
        daily_orders AS (
          SELECT
            ("created_at" AT TIME ZONE 'Asia/Dhaka')::date AS day,
            COUNT(*)::int AS total
          FROM "orders"
          WHERE "created_at" >= ${trendBounds.start}
            AND "created_at" <= ${trendBounds.end}
            AND "status" IN ('PENDING', 'ON_HOLD', 'CONFIRMED', 'READY_TO_DELIVER', 'SHIFT_TO_COURIER', 'PAID_RETURNED', 'DELIVERED')
          GROUP BY 1
        ),
        daily_visitors AS (
          SELECT "visit_date"::date AS day, COUNT(DISTINCT "ip")::int AS total
          FROM "visitor_visits"
          WHERE "visit_date" >= ${trendsStartDate}
            AND "visit_date" <= ${trendsEndDate}
          GROUP BY 1
        )
        SELECT
          days.day::text AS date,
          COALESCE(daily_orders.total, 0)::int AS orders,
          COALESCE(daily_visitors.total, 0)::int AS visitors
        FROM days
        LEFT JOIN daily_orders ON daily_orders.day = days.day
        LEFT JOIN daily_visitors ON daily_visitors.day = days.day
        ORDER BY days.day ASC
      `);
    }

    const totalAmountDue = Number(gmv._sum.total_amount_due ?? 0);
    const totalAdvanceAmount = Number(gmv._sum.advance_amount ?? 0);
    const totalShippingCharge = Number(gmv._sum.shipping_fee ?? 0);
    // Total Amount: shipping charge soho order value
    const totalAmount = totalAmountDue + totalAdvanceAmount;
    // Total Order Value: actual order value (shipping cost bad jabe)
    const totalOrderValue = Math.max(0, totalAmount - totalShippingCharge);

    return {
      range: {
        filter: query.filter,
        startDate: range.startDate,
        endDate: range.endDate,
      },
      orderSummary: {
        total: orderCount + incompleteCount,
        orders: orderCount,
        incomplete: incompleteCount,
        statuses: {
          ...statusCounts,
          INCOMPLETE: incompleteCount,
        },
        incompletePotentialAmount: Number(
          incompleteAmount._sum.total_amount ?? 0,
        ),
      },
      gmv: {
        amount: totalOrderValue, // Total Order Value card (shipping cost bad jabe)
        totalOrderValue: totalOrderValue,
        totalAmount: totalAmount, // Total Amount (shipping charge soho)
        totalAmountDue: totalAmountDue,
        totalShippingCharge: totalShippingCharge,
        orderCount: activeOrderCount,
        averageOrderValue:
          activeOrderCount > 0
            ? Number((totalOrderValue / activeOrderCount).toFixed(2))
            : 0,
      },
      shipping: {
        totalShippingCharge: totalShippingCharge,
        orderCount: activeOrderCount,
      },
      courierReturnCOD: {
        count: returnedCodOrders.length,
        demurrageCharges: Number(demurrageCharges.toFixed(2)),
        formula: "sum(max(shipping_fee - advance_amount, 0))",
        statuses: RETURN_STATUSES,
      },
      visitors: {
        uniqueIps: visitorCount,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(visitorCount / query.limit),
        data: paginatedVisitors,
      },
      trends: {
        startDate: trendsStartDate,
        endDate: trendsEndDate,
        daily: dailyTrends,
      },
    };
  }
}
