import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { HttpService } from "@nestjs/axios";
import { firstValueFrom } from "rxjs";
import { UpdateCourierSettingsDto } from "./dto/update-courier-settings.dto";

export interface ActiveCourierOption {
  code: "PATHAO" | "STEADFAST" | "REDX" | "PAPERFLY";
  name: string;
  logo: string;
  description: string;
}

@Injectable()
export class CourierSettingsService {
  private readonly logger = new Logger(CourierSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly http: HttpService,
  ) {}

  async getSettings() {
    let settings = await this.prisma.courierSettings.findUnique({
      where: { id: 1 },
    });

    if (!settings) {
      settings = await this.prisma.courierSettings.create({
        data: {
          id: 1,
          pathaoEnabled: false,
          pathaoBaseUrl: "https://api-hermes.pathao.com",
          steadfastEnabled: false,
          steadfastBaseUrl: "https://portal.packzy.com/api/v1",
          redxEnabled: false,
          redxBaseUrl: "https://openapi.redx.com.bd/v1.0.0-beta",
          paperflyEnabled: false,
          paperflyBaseUrl: "https://api.paperfly.com.bd",
        },
      });
    }

    return {
      pathaoEnabled: settings.pathaoEnabled,
      pathaoBaseUrl: settings.pathaoBaseUrl || "https://api-hermes.pathao.com",
      pathaoClientId: settings.pathaoClientId || "",
      pathaoClientSecret: settings.pathaoClientSecret || "",
      pathaoUsername: settings.pathaoUsername || "",
      pathaoPassword: settings.pathaoPassword || "",
      pathaoStoreId: settings.pathaoStoreId || null,
      pathaoSpecialInstruction: settings.pathaoSpecialInstruction || "",

      steadfastEnabled: settings.steadfastEnabled,
      steadfastBaseUrl: (
        settings.steadfastBaseUrl || "https://portal.packzy.com/api/v1"
      ).replace("portal.steadfast.com.bd", "portal.packzy.com"),
      steadfastApiKey: settings.steadfastApiKey || "",
      steadfastSecretKey: settings.steadfastSecretKey || "",

      redxEnabled: settings.redxEnabled,
      redxBaseUrl:
        settings.redxBaseUrl || "https://openapi.redx.com.bd/v1.0.0-beta",
      redxToken: settings.redxToken || "",
      redxStoreId: settings.redxStoreId || "",

      paperflyEnabled: settings.paperflyEnabled,
      paperflyBaseUrl:
        settings.paperflyBaseUrl || "https://api.paperfly.com.bd",
      paperflyUsername: settings.paperflyUsername || "",
      paperflyPassword: settings.paperflyPassword || "",
    };
  }

  async getActiveCouriers(): Promise<ActiveCourierOption[]> {
    const settings = await this.getSettings();
    const active: ActiveCourierOption[] = [];

    if (settings.pathaoEnabled) {
      active.push({
        code: "PATHAO",
        name: "Pathao Courier",
        logo: "/images/admin/pathao.png",
        description: "Automated parcel booking & nationwide delivery",
      });
    }

    if (settings.steadfastEnabled) {
      active.push({
        code: "STEADFAST",
        name: "Steadfast Courier",
        logo: "/images/admin/steadFast.png",
        description: "Fast doorstep delivery & COD tracking",
      });
    }

    if (settings.redxEnabled) {
      active.push({
        code: "REDX",
        name: "RedX Courier",
        logo: "/images/admin/redx.png",
        description: "Nationwide parcel logistics & tracking",
      });
    }

    if (settings.paperflyEnabled) {
      active.push({
        code: "PAPERFLY",
        name: "Paperfly Courier",
        logo: "/images/admin/paperfly.png",
        description: "Door-to-door parcel registration",
      });
    }

    return active;
  }

  async updateSettings(dto: UpdateCourierSettingsDto) {
    const data: any = {};

    if (dto.pathaoEnabled !== undefined) data.pathaoEnabled = dto.pathaoEnabled;
    if (dto.pathaoBaseUrl !== undefined) data.pathaoBaseUrl = dto.pathaoBaseUrl;
    if (dto.pathaoClientId !== undefined)
      data.pathaoClientId = dto.pathaoClientId;
    if (dto.pathaoClientSecret !== undefined)
      data.pathaoClientSecret = dto.pathaoClientSecret;
    if (dto.pathaoUsername !== undefined)
      data.pathaoUsername = dto.pathaoUsername;
    if (dto.pathaoPassword !== undefined)
      data.pathaoPassword = dto.pathaoPassword;
    if (dto.pathaoStoreId !== undefined)
      data.pathaoStoreId = dto.pathaoStoreId ? Number(dto.pathaoStoreId) : null;
    if (dto.pathaoSpecialInstruction !== undefined)
      data.pathaoSpecialInstruction = dto.pathaoSpecialInstruction;

    if (dto.steadfastEnabled !== undefined)
      data.steadfastEnabled = dto.steadfastEnabled;
    if (dto.steadfastBaseUrl !== undefined)
      data.steadfastBaseUrl = dto.steadfastBaseUrl;
    if (dto.steadfastApiKey !== undefined)
      data.steadfastApiKey = dto.steadfastApiKey;
    if (dto.steadfastSecretKey !== undefined)
      data.steadfastSecretKey = dto.steadfastSecretKey;

    if (dto.redxEnabled !== undefined) data.redxEnabled = dto.redxEnabled;
    if (dto.redxBaseUrl !== undefined) data.redxBaseUrl = dto.redxBaseUrl;
    if (dto.redxToken !== undefined) data.redxToken = dto.redxToken;
    if (dto.redxStoreId !== undefined) data.redxStoreId = dto.redxStoreId;

    if (dto.paperflyEnabled !== undefined)
      data.paperflyEnabled = dto.paperflyEnabled;
    if (dto.paperflyBaseUrl !== undefined)
      data.paperflyBaseUrl = dto.paperflyBaseUrl;
    if (dto.paperflyUsername !== undefined)
      data.paperflyUsername = dto.paperflyUsername;
    if (dto.paperflyPassword !== undefined)
      data.paperflyPassword = dto.paperflyPassword;

    await this.prisma.courierSettings.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
    });

    return await this.getSettings();
  }

  async testConnection(provider: string, payload?: any) {
    const p = provider.toUpperCase();
    const settings = await this.getSettings();

    if (p === "PATHAO") {
      const baseUrl = (
        payload?.baseUrl ||
        settings.pathaoBaseUrl ||
        "https://api-hermes.pathao.com"
      )
        .trim()
        .replace(/\/+$/, "");
      const clientId = (
        payload?.clientId ||
        settings.pathaoClientId ||
        process.env.PATHAO_CLIENT_ID ||
        ""
      ).trim();
      const clientSecret = (
        payload?.clientSecret ||
        settings.pathaoClientSecret ||
        process.env.PATHAO_CLIENT_SECRET ||
        ""
      ).trim();
      const username = (
        payload?.username ||
        settings.pathaoUsername ||
        process.env.PATHAO_USERNAME ||
        ""
      ).trim();
      const password = (
        payload?.password ||
        settings.pathaoPassword ||
        process.env.PATHAO_PASSWORD ||
        ""
      ).trim();

      if (!clientId || !clientSecret || !username || !password) {
        return {
          success: false,
          message:
            "Please provide Pathao Client ID, Client Secret, Username, and Password.",
        };
      }

      try {
        const res = await firstValueFrom(
          this.http.post(
            `${baseUrl}/aladdin/api/v1/issue-token`,
            {
              client_id: clientId,
              client_secret: clientSecret,
              username: username,
              password: password,
              grant_type: "password",
            },
            {
              headers: { "Content-Type": "application/json" },
              timeout: 10000,
            },
          ),
        );

        if (res.data && (res.data.access_token || res.data.token)) {
          return {
            success: true,
            message:
              "Pathao Connection Verified! Access token generated successfully.",
          };
        } else {
          return {
            success: false,
            message: res.data?.message || "Invalid response from Pathao API.",
          };
        }
      } catch (err: any) {
        const errorMsg =
          err?.response?.data?.message ||
          err?.response?.data?.error_description ||
          err?.message ||
          "Failed to connect to Pathao API";
        return {
          success: false,
          message: `Pathao Connection Failed: ${errorMsg}`,
        };
      }
    }

    if (p === "STEADFAST") {
      const rawBaseUrl = (
        payload?.baseUrl ||
        settings.steadfastBaseUrl ||
        "https://portal.packzy.com/api/v1"
      )
        .trim()
        .replace("portal.steadfast.com.bd", "portal.packzy.com")
        .replace(/\/+$/, "");
      const baseUrl = rawBaseUrl.endsWith("portal.packzy.com")
        ? `${rawBaseUrl}/api/v1`
        : rawBaseUrl;
      const apiKey = (
        payload?.apiKey ||
        settings.steadfastApiKey ||
        process.env.STEADFAST_API_KEY ||
        ""
      ).trim();
      const secretKey = (
        payload?.secretKey ||
        settings.steadfastSecretKey ||
        process.env.STEADFAST_SECRET_KEY ||
        ""
      ).trim();

      if (!apiKey || !secretKey) {
        return {
          success: false,
          message: "Please provide Steadfast API Key and Secret Key.",
        };
      }

      try {
        const res = await firstValueFrom(
          this.http.get(`${baseUrl}/get_balance`, {
            headers: {
              "Api-Key": apiKey,
              "Secret-Key": secretKey,
              Accept: "application/json",
            },
            timeout: 10000,
          }),
        );

        if (res.data && res.data.status === 200) {
          return {
            success: true,
            message: `Steadfast Connection Verified! Account Balance: ৳${res.data.current_balance ?? 0}`,
          };
        } else {
          return {
            success: false,
            message: res.data?.message || "Invalid Steadfast credentials",
          };
        }
      } catch (err: any) {
        const status = err?.response?.status;
        const data = err?.response?.data;
        let detail = "";
        if (typeof data === "string") {
          const trimmed = data.trim();
          if (trimmed && !trimmed.startsWith("<")) {
            detail = trimmed;
          }
        } else if (data && typeof data === "object") {
          detail = data.message || data.error_description || "";
        }
        const errorMsg =
          status === 401
            ? `Unauthorized (401)${detail ? `: ${detail}` : ""}. Please verify your API Key and Secret Key and ensure API access is active in the Steadfast portal.`
            : detail || err?.message || "Failed to connect to Steadfast API";
        return {
          success: false,
          message: `Steadfast Connection Failed: ${errorMsg}`,
        };
      }
    }

    return {
      success: false,
      message: `Provider ${provider} test connection not implemented.`,
    };
  }
}
