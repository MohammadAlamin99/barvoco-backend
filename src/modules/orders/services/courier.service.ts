import { Injectable, BadRequestException } from "@nestjs/common";
import { HttpService } from "@nestjs/axios";
import { firstValueFrom } from "rxjs";
import { AxiosResponse } from "axios";
import { Prisma } from "@prisma/client";
import { PrismaService } from "src/prisma/prisma.service";

interface CourierOrder {
  order_number: string;
  payment_status?: string;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  total_amount_due: Prisma.Decimal;
  total_weight: Prisma.Decimal | null;
  courier_city_id: number | null;
  courier_zone_id: number | null;
  courier_area_id: number | null;
  tracking_code: string | null;
}

function getEffectiveCodAmount(order: CourierOrder): number {
  if (order.payment_status?.toUpperCase() === "PAID") return 0;
  return Math.max(0, Number(order.total_amount_due) || 0);
}

interface CourierBookingResult {
  tracking_code: string;
  courier_status: string;
}

function asRecord(
  value: unknown,
  description: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Invalid ${description} response from courier.`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, description: string): string {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error(`Missing ${description} in courier response.`);
  }
  return String(value);
}

function normalizeBdPhone(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("880")) {
    return digits.slice(2);
  }
  if (digits.length === 10 && digits.startsWith("1")) {
    return `0${digits}`;
  }
  return digits || (phone || "").trim();
}

function extractAxiosErrorMessage(err: unknown, fallback: string): string {
  const axiosErr = err as {
    response?: {
      status?: number;
      data?:
        | string
        | {
            errors?: Record<string, unknown>;
            message?: string;
            error_description?: string;
          };
    };
    message?: string;
  };
  const status = axiosErr?.response?.status;
  const data = axiosErr?.response?.data;
  let detail = "";

  if (typeof data === "string") {
    const trimmed = data.trim();
    if (trimmed && !trimmed.startsWith("<")) {
      detail = trimmed;
    }
  } else if (data && typeof data === "object") {
    if (data.errors && typeof data.errors === "object") {
      const detailed = Object.entries(data.errors)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
        .join(" | ");
      if (detailed) detail = detailed;
    }
    if (!detail) {
      detail = data.message || data.error_description || "";
    }
  }

  if (status === 401) {
    return `Unauthorized (401)${detail ? `: ${detail}` : ""}. Please verify your API Key and Secret Key and ensure API access is active in the courier portal.`;
  }

  return detail || axiosErr?.message || fallback;
}

@Injectable()
export class CourierService {
  constructor(
    private readonly http: HttpService,
    private readonly prisma: PrismaService,
  ) {}

  private async getCourierSettings() {
    try {
      return await this.prisma.courierSettings.findUnique({
        where: { id: 1 },
      });
    } catch {
      return null;
    }
  }

  async bookOrder(
    order: CourierOrder,
    courierName: string,
  ): Promise<CourierBookingResult> {
    const provider = courierName.trim().toUpperCase();
    const settings = await this.getCourierSettings();

    if (settings) {
      if (provider === "PATHAO" && !settings.pathaoEnabled) {
        throw new BadRequestException(
          "Pathao Courier is currently disabled. Please enable it in Courier Settings.",
        );
      }
      if (provider === "STEADFAST" && !settings.steadfastEnabled) {
        throw new BadRequestException(
          "Steadfast Courier is currently disabled. Please enable it in Courier Settings.",
        );
      }
      if (provider === "REDX" && !settings.redxEnabled) {
        throw new BadRequestException(
          "RedX Courier is currently disabled. Please enable it in Courier Settings.",
        );
      }
      if (provider === "PAPERFLY" && !settings.paperflyEnabled) {
        throw new BadRequestException(
          "Paperfly Courier is currently disabled. Please enable it in Courier Settings.",
        );
      }
    }

    switch (provider) {
      case "STEADFAST":
        return await this.bookSteadfast(order);
      case "PATHAO":
        return await this.bookPathao(order);
      case "REDX":
        return await this.bookRedX(order);
      case "PAPERFLY":
        return await this.bookPaperfly(order);
      case "CARRYBEE":
      case "EDESH":
        return await this.bookCarrybee(order);
      case "MANUAL":
        return {
          tracking_code: order.tracking_code || "MANUAL-" + Date.now(),
          courier_status: "Handed Over",
        };
      default:
        throw new BadRequestException(`Provider ${courierName} not supported.`);
    }
  }

  private async bookSteadfast(order: CourierOrder) {
    const settings = await this.getCourierSettings();
    const rawUrl = (
      settings?.steadfastBaseUrl ||
      process.env.STEADFAST_URL ||
      "https://portal.packzy.com/api/v1"
    )
      .trim()
      .replace("portal.steadfast.com.bd", "portal.packzy.com")
      .replace(/\/+$/, "");
    const url = rawUrl.endsWith("portal.packzy.com")
      ? `${rawUrl}/api/v1`
      : rawUrl;
    const apiKey = (
      settings?.steadfastApiKey ||
      process.env.STEADFAST_API_KEY ||
      ""
    ).trim();
    const secretKey = (
      settings?.steadfastSecretKey ||
      process.env.STEADFAST_SECRET_KEY ||
      ""
    ).trim();

    if (!apiKey || !secretKey) {
      throw new BadRequestException(
        "Steadfast credentials (API Key and Secret Key) are not configured.",
      );
    }

    try {
      const res: AxiosResponse<unknown> = await firstValueFrom(
        this.http.post(
          `${url}/create_order`,
          {
            invoice: order.order_number,
            recipient_name: (order.customer_name || "Customer").trim(),
            recipient_phone: normalizeBdPhone(order.customer_phone || ""),
            recipient_address: (order.customer_address || "Bangladesh").trim(),
            cod_amount: getEffectiveCodAmount(order),
          },
          {
            headers: {
              "Api-Key": apiKey,
              "Secret-Key": secretKey,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
          },
        ),
      );

      const response = asRecord(res.data, "Steadfast");
      if (response.status === 200) {
        const consignment = asRecord(
          response.consignment,
          "Steadfast consignment",
        );
        return {
          tracking_code: asString(
            consignment.consignment_id ?? consignment.tracking_code,
            "Steadfast tracking code",
          ),
          courier_status: asString(
            consignment.status ?? "in_review",
            "Steadfast status",
          ),
        };
      }

      const errorDetails =
        response.errors && typeof response.errors === "object"
          ? Object.entries(response.errors as Record<string, unknown>)
              .map(
                ([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`,
              )
              .join(" | ")
          : typeof response.message === "string"
            ? response.message
            : "Failed to create consignment in Steadfast";
      throw new BadRequestException(errorDetails);
    } catch (err: unknown) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      throw new BadRequestException(
        extractAxiosErrorMessage(
          err,
          "Failed to create consignment in Steadfast",
        ),
      );
    }
  }

  private async bookPathao(order: CourierOrder) {
    const settings = await this.getCourierSettings();
    const token = await this.getPathaoToken(settings);
    const url = (
      settings?.pathaoBaseUrl ||
      process.env.PATHAO_URL ||
      "https://api-hermes.pathao.com"
    )
      .trim()
      .replace(/\/+$/, "");
    const storeId = Number(
      settings?.pathaoStoreId || process.env.PATHAO_STORE_ID,
    );

    if (!storeId) {
      throw new BadRequestException("Pathao Store ID is not configured.");
    }

    let address = (order.customer_address || "").trim();
    if (address.length < 10) {
      address = address
        ? `${address}, Bangladesh`
        : "Customer Delivery Address, Bangladesh";
    }

    try {
      const res: AxiosResponse<unknown> = await firstValueFrom(
        this.http.post(
          `${url}/aladdin/api/v1/orders`,
          {
            store_id: storeId,
            merchant_order_id: order.order_number,
            recipient_name: order.customer_name || "Customer",
            recipient_phone: order.customer_phone,
            recipient_address: address,
            recipient_city: order.courier_city_id
              ? Number(order.courier_city_id)
              : undefined,
            recipient_zone: order.courier_zone_id
              ? Number(order.courier_zone_id)
              : undefined,
            recipient_area: order.courier_area_id
              ? Number(order.courier_area_id)
              : undefined,
            delivery_type: 48, // 48 is for Normal Delivery in Pathao
            item_description: "E-commerce products",
            special_instruction:
              settings?.pathaoSpecialInstruction || undefined,
            amount_to_collect: getEffectiveCodAmount(order),
            item_type: 2,
            item_weight: Number(order.total_weight) || 0.5,
            item_quantity: 1,
          },
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          },
        ),
      );
      const response = asRecord(res.data, "Pathao");
      const data = asRecord(response.data, "Pathao order");
      return {
        tracking_code: asString(data.consignment_id, "Pathao tracking code"),
        courier_status: asString(data.order_status, "Pathao status"),
      };
    } catch (err: any) {
      const data = err?.response?.data;
      let detailedErrors = "";
      if (data?.errors && typeof data.errors === "object") {
        detailedErrors = Object.entries(data.errors)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
          .join(" | ");
      }
      const msg =
        detailedErrors ||
        data?.message ||
        data?.error_description ||
        err?.message ||
        "Failed to create consignment in Pathao";
      throw new BadRequestException(msg);
    }
  }

  private async bookRedX(order: CourierOrder) {
    const settings = await this.getCourierSettings();
    const url = (
      settings?.redxBaseUrl ||
      process.env.REDX_URL ||
      "https://openapi.redx.com.bd/v1.0.0-beta"
    )
      .trim()
      .replace(/\/+$/, "");
    const token = (settings?.redxToken || process.env.REDX_TOKEN || "").trim();
    if (!token) {
      throw new BadRequestException("RedX API Access Token is not configured.");
    }
    const pickupStoreId = String(
      settings?.redxStoreId || process.env.REDX_STORE_ID || "",
    );
    try {
      const res: AxiosResponse<unknown> = await firstValueFrom(
        this.http.post(
          `${url}/parcel`,
          {
            customer_name: order.customer_name,
            customer_phone: order.customer_phone,
            customer_address: order.customer_address,
            delivery_area: "Online Order", // Fallback string, ID is what matters
            delivery_area_id: Number(order.courier_area_id),
            cash_collection_amount: String(getEffectiveCodAmount(order)),
            pickup_store_id: pickupStoreId,
            parcel_weight: String((Number(order.total_weight) || 0.5) * 1000),
            value: String(order.total_amount_due),
            merchant_invoice_id: order.order_number,
          },
          {
            headers: {
              "API-ACCESS-TOKEN": `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          },
        ),
      );
      const response = asRecord(res.data, "RedX");
      return {
        tracking_code: asString(response.tracking_id, "RedX tracking code"),
        courier_status: "Pending",
      };
    } catch (e: unknown) {
      if (e instanceof BadRequestException) {
        throw e;
      }
      const message = extractAxiosErrorMessage(
        e,
        "Failed to create consignment in RedX",
      );
      console.error("RedX Validation Error:", message);
      throw new BadRequestException(message);
    }
  }

  private async bookPaperfly(order: CourierOrder) {
    const settings = await this.getCourierSettings();
    const user = (
      settings?.paperflyUsername ||
      process.env.PAPERFLY_USER ||
      ""
    ).trim();
    const pass = (
      settings?.paperflyPassword ||
      process.env.PAPERFLY_PASS ||
      ""
    ).trim();
    if (!user || !pass) {
      throw new BadRequestException(
        "Paperfly credentials (Username and Password) are not configured.",
      );
    }
    const auth = Buffer.from(`${user}:${pass}`).toString("base64");
    const url = (
      settings?.paperflyBaseUrl ||
      process.env.PAPERFLY_URL ||
      "https://api.paperfly.com.bd"
    )
      .trim()
      .replace(/\/+$/, "");
    try {
      const res: AxiosResponse<unknown> = await firstValueFrom(
        this.http.post(
          `${url}/OrderRegistration`,
          {
            merOrderNo: order.order_number,
            custName: order.customer_name,
            custPhone: order.customer_phone,
            custAddr: order.customer_address,
            packagePrice: getEffectiveCodAmount(order),
          },
          {
            headers: {
              Authorization: `Basic ${auth}`,
              "Content-Type": "application/json",
            },
          },
        ),
      );
      const response = asRecord(res.data, "Paperfly");
      if (
        !Array.isArray(response.successList) ||
        response.successList.length === 0
      ) {
        throw new BadRequestException(
          "Paperfly response did not contain a tracking number.",
        );
      }
      const firstSuccess = asRecord(response.successList[0], "Paperfly order");
      return {
        tracking_code: asString(
          firstSuccess.trackingNo,
          "Paperfly tracking number",
        ),
        courier_status: "Registered",
      };
    } catch (err: unknown) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      throw new BadRequestException(
        extractAxiosErrorMessage(
          err,
          "Failed to create consignment in Paperfly",
        ),
      );
    }
  }

  private async bookCarrybee(order: CourierOrder) {
    const url = (process.env.CARRYBEE_URL || "").trim();
    const clientId = (process.env.CARRYBEE_CLIENT_ID || "").trim();
    const clientSecret = (process.env.CARRYBEE_CLIENT_SECRET || "").trim();
    const clientContext = (process.env.CARRYBEE_CLIENT_CONTEXT || "").trim();
    const storeId = Number(process.env.CARRYBEE_STORE_ID) || 1;

    try {
      const res: AxiosResponse<unknown> = await firstValueFrom(
        this.http.post(
          `${url}/api/v2/orders`,
          {
            merchant_order_id: order.order_number,
            store_id: storeId,
            product_type: 1, // 1 = Parcel
            delivery_type: 1, // 1 = Regular
            recipient_name: order.customer_name,
            recipient_phone: order.customer_phone,
            recipient_address: order.customer_address,
            amount_to_collect: getEffectiveCodAmount(order),
            item_weight: Math.max(1, Number(order.total_weight) || 1),
          },
          {
            headers: {
              "Client-Id": clientId,
              "Client-Secret": clientSecret,
              "Client-Context": clientContext,
              "Content-Type": "application/json",
            },
          },
        ),
      );
      const response = asRecord(res.data, "Carrybee");
      const nestedData =
        typeof response.data === "object" &&
        response.data !== null &&
        !Array.isArray(response.data)
          ? (response.data as Record<string, unknown>)
          : {};
      const trackingCode =
        response.consignment_id ||
        response.tracking_code ||
        response.order_id ||
        nestedData.tracking_code;
      return {
        tracking_code: asString(trackingCode, "Carrybee tracking code"),
        courier_status: "Pending",
      };
    } catch (e: unknown) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      console.error("Carrybee booking error:", errorMessage);
      throw e;
    }
  }

  private async getPathaoToken(providedSettings?: any) {
    const settings = providedSettings || (await this.getCourierSettings());
    const url = (
      settings?.pathaoBaseUrl ||
      process.env.PATHAO_URL ||
      "https://api-hermes.pathao.com"
    )
      .trim()
      .replace(/\/+$/, "");
    const clientId = (
      settings?.pathaoClientId ||
      process.env.PATHAO_CLIENT_ID ||
      ""
    ).trim();
    const clientSecret = (
      settings?.pathaoClientSecret ||
      process.env.PATHAO_CLIENT_SECRET ||
      ""
    ).trim();
    const username = (
      settings?.pathaoUsername ||
      process.env.PATHAO_USERNAME ||
      ""
    ).trim();
    const password = (
      settings?.pathaoPassword ||
      process.env.PATHAO_PASSWORD ||
      ""
    ).trim();

    if (!clientId || !clientSecret || !username || !password) {
      throw new BadRequestException(
        "Pathao credentials (Client ID, Secret, Username, Password) are not configured.",
      );
    }

    const payload = {
      client_id: clientId,
      client_secret: clientSecret,
      username: username,
      password: password,
      grant_type: "password",
    };
    const res: AxiosResponse<unknown> = await firstValueFrom(
      this.http.post(`${url}/aladdin/api/v1/issue-token`, payload),
    );
    const response = asRecord(res.data, "Pathao token");
    return asString(response.access_token, "Pathao access token");
  }
}
