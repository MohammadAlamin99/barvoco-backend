import { Injectable, BadRequestException, InternalServerErrorException } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { UpdateVisualSearchDto, TestVisualSearchKeyDto } from "./dto/update-visual-search.dto";

const FALLBACK_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest",
  "gemini-3.8-flash",
];

@Injectable()
export class VisualSearchService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings() {
    let settings = await this.prisma.visualSearchSettings.findFirst();

    if (!settings) {
      settings = await this.prisma.visualSearchSettings.create({
        data: {
          isEnabled: false,
          model: "gemini-3.5-flash",
          searchLimit: 20,
          apiKey: "",
        },
      });
    }

    return {
      id: settings.id,
      isEnabled: settings.isEnabled,
      apiKey: settings.apiKey || "",
      model: settings.model || "gemini-3.5-flash",
      searchLimit: settings.searchLimit || 20,
      updatedAt: settings.updatedAt,
    };
  }

  async getPublicSettings() {
    const settings = await this.getSettings();
    return {
      isEnabled: settings.isEnabled,
      model: settings.model,
    };
  }

  async updateSettings(dto: UpdateVisualSearchDto) {
    const existing = await this.prisma.visualSearchSettings.findFirst();

    const data: any = {};
    if (dto.isEnabled !== undefined) data.isEnabled = dto.isEnabled;
    if (dto.apiKey !== undefined) data.apiKey = dto.apiKey.trim();
    if (dto.model !== undefined) data.model = dto.model.trim();
    if (dto.searchLimit !== undefined) data.searchLimit = dto.searchLimit;

    let updated;
    if (existing) {
      updated = await this.prisma.visualSearchSettings.update({
        where: { id: existing.id },
        data,
      });
    } else {
      updated = await this.prisma.visualSearchSettings.create({
        data: {
          isEnabled: dto.isEnabled ?? false,
          apiKey: dto.apiKey?.trim() || "",
          model: dto.model?.trim() || "gemini-3.5-flash",
          searchLimit: dto.searchLimit || 20,
        },
      });
    }

    return {
      id: updated.id,
      isEnabled: updated.isEnabled,
      apiKey: updated.apiKey || "",
      model: updated.model || "gemini-3.5-flash",
      searchLimit: updated.searchLimit || 20,
      updatedAt: updated.updatedAt,
    };
  }

  async testKey(dto: TestVisualSearchKeyDto) {
    const { apiKey, model = "gemini-3.5-flash" } = dto;
    if (!apiKey || !apiKey.trim()) {
      throw new BadRequestException("API key is required");
    }

    const cleanKey = apiKey.trim();
    const modelsToTry = [model, ...FALLBACK_MODELS.filter((m) => m !== model)];

    let successfulModel = "";
    let reply = "";
    let lastError: any = null;

    for (const curModel of modelsToTry) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${curModel}:generateContent?key=${cleanKey}`;
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: "Hello! Reply with one word: 'CONNECTED'" }],
              },
            ],
          }),
        });

        const data = await res.json();
        if (res.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
          successfulModel = curModel;
          reply = data.candidates[0].content.parts[0].text.trim();
          break;
        } else {
          lastError = data?.error;
          if (
            lastError?.message?.includes("API key not valid") ||
            lastError?.message?.includes("API_KEY_INVALID")
          ) {
            throw new BadRequestException("Google Gemini API Key is invalid.");
          }
        }
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        lastError = err;
      }
    }

    if (!successfulModel) {
      throw new BadRequestException(
        lastError?.message || "Failed to connect to Google Gemini with this key."
      );
    }

    return {
      success: true,
      message: `Connected successfully! (Model: ${successfulModel})`,
      model: successfulModel,
      reply,
    };
  }

  async searchByImage(file: Express.Multer.File) {
    if (!file || !file.buffer) {
      throw new BadRequestException("No image file uploaded");
    }

    const settings = await this.getSettings();
    const apiKey = settings.apiKey?.trim() || process.env.GEMINI_API_KEY;
    const requestedModel = settings.model?.trim() || "gemini-3.5-flash";

    if (!apiKey) {
      throw new BadRequestException(
        "Gemini API key is not configured in Admin Dashboard -> Settings -> Manage Shop -> AI Visual Search"
      );
    }

    const base64Data = file.buffer.toString("base64");
    const mimeType = file.mimetype || "image/jpeg";

    const prompt = `You are an expert e-commerce visual search AI.
Analyze the product in this image.
Return ONLY a valid JSON object without markdown:
{
  "detectedProduct": "Short title in 2-4 words (e.g. 'Men Casual Sneaker', 'Floral Cotton Saree', 'Leather Handbag')",
  "category": "Broad category name",
  "color": "Dominant color(s)",
  "searchQuery": "2 to 3 the most specific keywords to search in store catalog (e.g. 'sneaker shoe' or 'leather bag')",
  "secondaryQuery": "1 to 2 word broader keyword as fallback",
  "tags": ["tag1", "tag2"]
}`;

    const modelsToTry = [
      requestedModel,
      ...FALLBACK_MODELS.filter((m) => m !== requestedModel),
    ];

    let geminiData: any = null;
    let geminiOk = false;
    let lastErrMsg = "Gemini Vision API error";

    for (const curModel of modelsToTry) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${curModel}:generateContent?key=${apiKey}`;
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  {
                    inline_data: {
                      mime_type: mimeType,
                      data: base64Data,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              response_mime_type: "application/json",
              temperature: 0.2,
            },
          }),
        });

        const data = await res.json();
        if (res.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
          geminiData = data;
          geminiOk = true;
          break;
        } else {
          lastErrMsg = data?.error?.message || `Status ${res.status}`;
        }
      } catch (err) {
        lastErrMsg = err instanceof Error ? err.message : String(err);
      }
    }

    if (!geminiOk || !geminiData) {
      throw new InternalServerErrorException(lastErrMsg);
    }

    const rawText =
      geminiData.candidates[0].content.parts[0].text.trim() || "{}";

    let parsed: any = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const clean = rawText.replace(/```json/g, "").replace(/```/g, "").trim();
      parsed = JSON.parse(clean || "{}");
    }

    const searchQuery = (parsed.searchQuery || parsed.detectedProduct || "").trim();
    const secondaryQuery = (parsed.secondaryQuery || "").trim();

    // Query Products from PostgreSQL DB
    const searchTerms = [searchQuery, secondaryQuery].filter(Boolean);
    let matchedProducts: any[] = [];

    for (const term of searchTerms) {
      if (!term) continue;
      const words = term.split(" ").filter((w: string) => w.length > 2);
      
      matchedProducts = await this.prisma.products.findMany({
        where: {
          OR: [
            { name: { contains: term, mode: "insensitive" } },
            ...words.map((w: string) => ({ name: { contains: w, mode: "insensitive" as const } })),
            { search_tags: { contains: term, mode: "insensitive" } },
            { description: { contains: term, mode: "insensitive" } },
          ],
        },
        take: settings.searchLimit || 20,
        select: {
          id: true,
          name: true,
          slug: true,
          sell_price: true,
          regular_price: true,
          images: true,
          quantity: true,
        },
      });

      if (matchedProducts.length > 0) break;
    }

    return {
      success: true,
      data: {
        detectedProduct: parsed.detectedProduct || "Product",
        category: parsed.category || "",
        color: parsed.color || "",
        searchQuery: searchQuery || secondaryQuery,
        tags: parsed.tags || [],
        products: matchedProducts,
        totalFound: matchedProducts.length,
      },
    };
  }
}
