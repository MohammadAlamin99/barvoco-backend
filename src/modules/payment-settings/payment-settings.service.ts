import { Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { UpdatePaymentSettingsDto } from "./dto/update-payment-settings.dto";
import { PaymentSettings } from "@prisma/client";

export const DEFAULT_SSLCOMMERZ_INSTRUCTIONS = `### SSLCommerz Payment Gateway Integration Guide (সম্পূর্ণ নির্দেশিকা)

SSLCommerz হলো বাংলাদেশের সবচেয়ে জনপ্রিয় এবং নির্ভরযোগ্য পেমেন্ট গেটওয়ে। এটি সক্রিয় করার মাধ্যমে গ্রাহকরা কার্ড (Visa, Mastercard, Amex), মোবাইল ব্যাংকিং (bKash, Nagad, Rocket, Upay) ও ইন্টারনেট ব্যাংকিংয়ের মাধ্যমে তাত্ক্ষণিক পেমেন্ট করতে পারবেন।

---

#### ১. মার্চেন্ট অ্যাকাউন্ট ও ক্রেডেনশিয়াল
* **স্যান্ডবক্স / টেস্ট অ্যাকাউন্ট:** [https://sandbox.sslcommerz.com](https://sandbox.sslcommerz.com)
* **লাইভ মার্চেন্ট পোর্টাল:** [https://merchant.sslcommerz.com](https://merchant.sslcommerz.com)
* মার্চেন্ট প্যানেলে লগইন করে আপনার **Store ID** ও **Store Password** কপি করে নিন।

#### ২. মোড নির্বাচন (Sandbox vs Live)
* **Live Mode OFF (স্যান্ডবক্স মোড):** টেস্ট পেমেন্টের জন্য। আপনি ডেমো কার্ড বা টেস্ট ওয়ালেট দিয়ে পেমেন্ট টেস্ট করতে পারবেন।
* **Live Mode ON (লাইভ মোড):** আসল গ্রাহকদের কাছ থেকে প্রকৃত টাকা গ্রহণের জন্য এটি চালু করুন।

#### ৩. IPN (Instant Payment Notification) URL সেটআপ
আপনার SSLCommerz মার্চেন্ট প্যানেলে লগইন করুন -> **Settings** -> **IPN Settings**-এ যান এবং নিচের URL টি সংরক্ষণ করুন:
* **IPN URL:** \`{BACKEND_URL}/api/v1/sslcommerz/ipn\`
* **HTTP Method:** \`POST\`

#### ৪. গেটওয়ে সক্রিয়করণ
* আপনার **Store ID** এবং **Store Password** প্রদান করুন।
* **SSLCommerz Enable** টগলটি চালু (ON) করে সেভ বাটনে চাপুন।
* সাথে সাথে আপনার অনলাইন পেমেন্ট গেটওয়ে চেকআউটের জন্য প্রস্তুত হয়ে যাবে!`;

@Injectable()
export class PaymentSettingsService {
  constructor(private prisma: PrismaService) {}

  async getSettings(): Promise<PaymentSettings> {
    const settings = await this.prisma.paymentSettings.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        cod_enabled: true,
        online_payment_enabled: true,
        sslcommerz_enabled: false,
        sslcommerz_is_live: false,
        sslcommerz_instructions: DEFAULT_SSLCOMMERZ_INSTRUCTIONS,
      },
    });

    if (!settings.sslcommerz_instructions) {
      settings.sslcommerz_instructions = DEFAULT_SSLCOMMERZ_INSTRUCTIONS;
    }

    return settings;
  }

  async updateSettings(
    dto: UpdatePaymentSettingsDto,
  ): Promise<PaymentSettings> {
    const data = { ...dto };
    if (dto.sslcommerz_enabled === true) {
      data.online_payment_enabled = true;
    }
    return await this.prisma.paymentSettings.upsert({
      where: { id: 1 },
      update: data,
      create: {
        id: 1,
        ...data,
        sslcommerz_instructions:
          dto.sslcommerz_instructions ?? DEFAULT_SSLCOMMERZ_INSTRUCTIONS,
      },
    });
  }

  async getPublicSettings() {
    const settings = await this.getSettings();

    return {
      cod_enabled: settings.cod_enabled,
      online_payment_enabled: settings.online_payment_enabled,
      gateways: {
        cod: {
          id: "COD",
          title: "Cash on Delivery",
          enabled: settings.cod_enabled,
        },
        sslcommerz: {
          id: "SSLCOMMERZ",
          title: "Pay Online (Cards / bKash / Nagad / NetBanking)",
          enabled:
            settings.online_payment_enabled && settings.sslcommerz_enabled,
          is_live: settings.sslcommerz_is_live,
          is_ready: Boolean(
            settings.sslcommerz_enabled &&
            settings.sslcommerz_store_id &&
            settings.sslcommerz_store_password,
          ),
        },
      },
    };
  }
}
