import { Injectable, BadRequestException } from "@nestjs/common";
import { HttpService } from "@nestjs/axios";
import { PrismaService } from "src/prisma/prisma.service";
import { firstValueFrom } from "rxjs";

function asRecord(
  value: unknown,
  description: string,
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Invalid ${description} response.`);
  }
  return value as Record<string, unknown>;
}

function asNumber(value: unknown, description: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed)) {
    throw new Error(`Invalid ${description} in courier response.`);
  }
  return parsed;
}

@Injectable()
export class GeographySyncService {
  constructor(
    private prisma: PrismaService,
    private http: HttpService,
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

  async syncPathaoCities() {
    try {
      const settings = await this.getCourierSettings();
      const token = await this.getPathaoToken(settings);
      const url = (
        settings?.pathaoBaseUrl ||
        process.env.PATHAO_URL ||
        "https://api-hermes.pathao.com"
      )
        .trim()
        .replace(/\/+$/, "");

      const res = await firstValueFrom(
        this.http.get<unknown>(
          `${url}/aladdin/api/v1/countries/1/city-list`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        ),
      );
      // Pathao's new API wraps the array inside data.data
      const response = asRecord(res.data, "Pathao city list");
      const responseData = response.data;
      const citiesData =
        typeof responseData === "object" &&
        responseData !== null &&
        !Array.isArray(responseData)
          ? (responseData as Record<string, unknown>).data
          : responseData;

      if (!Array.isArray(citiesData)) {
        throw new Error(
          typeof response.message === "string"
            ? response.message
            : "Invalid credentials or response from Pathao",
        );
      }

      const cities = citiesData.map((entry) => {
        const city = asRecord(entry, "Pathao city");
        if (typeof city.city_name !== "string" || !city.city_name) {
          throw new Error("Invalid city name in Pathao response.");
        }
        return {
          city_id: asNumber(city.city_id, "Pathao city ID"),
          city_name: city.city_name,
        };
      });

      for (const city of cities) {
        await this.prisma.courierGeographies.upsert({
          where: { external_id: city.city_id },
          update: { name: city.city_name },
          create: {
            courier_name: "PATHAO",
            type: "CITY",
            name: city.city_name,
            external_id: city.city_id,
          },
        });
      }
      return { success: true, count: cities.length };
    } catch (e) {
      throw new BadRequestException(
        `Pathao sync error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  async syncRedXAreas() {
    try {
      const res = await firstValueFrom(
        this.http.get<unknown>(`${process.env.REDX_URL}/areas`, {
          headers: { "API-ACCESS-TOKEN": `Bearer ${process.env.REDX_TOKEN}` },
        }),
      );
      const response = asRecord(res.data, "RedX areas");
      if (!Array.isArray(response.areas)) {
        throw new Error("Invalid areas response from RedX.");
      }
      const areas = response.areas.map((entry) => {
        const area = asRecord(entry, "RedX area");
        if (
          typeof area.name !== "string" ||
          typeof area.district_name !== "string"
        ) {
          throw new Error("Invalid area names in RedX response.");
        }
        return {
          id: asNumber(area.id, "RedX area ID"),
          name: area.name,
          district_name: area.district_name,
          district_id: asNumber(area.district_id, "RedX district ID"),
        };
      });
      for (const area of areas) {
        await this.prisma.courierGeographies.upsert({
          where: { external_id: area.id },
          update: { name: `${area.name} (${area.district_name})` },
          create: {
            courier_name: "REDX",
            type: "AREA",
            name: `${area.name} (${area.district_name})`,
            external_id: area.id,
            parent_id: area.district_id,
          },
        });
      }
      return { success: true, count: areas.length };
    } catch (e) {
      throw new BadRequestException(
        `RedX sync error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  syncCarrybeeAreas() {
    return {
      success: true,
      message:
        "Carrybee does not require geography sync. Orders can be placed directly with recipient address.",
    };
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
      throw new Error(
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
    const res = await firstValueFrom(
      this.http.post<unknown>(
        `${url}/aladdin/api/v1/issue-token`,
        payload,
      ),
    );
    const response = asRecord(res.data, "Pathao token");
    if (typeof response.access_token !== "string") {
      throw new Error("Pathao token response did not contain an access token.");
    }
    return response.access_token;
  }
}
