import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { EmailSettings, Prisma } from "@prisma/client";
import * as nodemailer from "nodemailer";
import * as path from "path";
import * as fs from "fs";
import {
  SendTestEmailDto,
  UpdateEmailSettingsDto,
} from "./dto/update-email-settings.dto";

export interface OrderTriggerPayload {
  id?: string;
  order_number?: string;
  customer_note?: string | null;
  user_id?: string | null;
  customer_name?: string | null;
  total_amount_due?: Prisma.Decimal | number | string | null;
  shipping_zone_key?: string | null;
  [key: string]: unknown;
}

interface EmailLogoResult {
  logoHtml: string;
  attachments: Array<{
    filename: string;
    path: string;
    cid: string;
  }>;
}

interface EmailTriggersMap {
  orderConfirmed?: boolean;
  orderCanceled?: boolean;
  [key: string]: boolean | undefined;
}

const DEFAULT_CONFIRMED_BODY = `Dear {Client Name},

Great news! Your order #{Order Number} has been confirmed and is now being processed.

Thank you for shopping with {Shop Name}!`;

const DEFAULT_CANCELED_BODY = `Dear {Client Name},

Your order #{Order Number} with {Shop Name} has been canceled.

If you have any questions or need further assistance, please feel free to contact our customer support.

Thank you,
{Shop Name}`;

@Injectable()
export class EmailSettingsService {
  private readonly logger = new Logger(EmailSettingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getSettings(): Promise<EmailSettings> {
    let settings = await this.prisma.emailSettings.findFirst();

    if (!settings) {
      settings = await this.prisma.emailSettings.create({
        data: {
          smtpHost: "smtp.gmail.com",
          smtpPort: 465,
          smtpUser: "orders@opbd.shop",
          smtpPass: "",
          senderName: "Overseas Products",
          encryption: "SSL",
          isActive: true,
          triggers: {
            orderConfirmed: true,
            orderCanceled: true,
          },
          orderConfirmedSubject:
            "Your Order #{Order Number} has been confirmed - {Shop Name}",
          orderConfirmedBody: DEFAULT_CONFIRMED_BODY,
          orderCanceledSubject:
            "Your Order #{Order Number} has been canceled - {Shop Name}",
          orderCanceledBody: DEFAULT_CANCELED_BODY,
        },
      });
    }

    return settings;
  }

  async updateSettings(dto: UpdateEmailSettingsDto) {
    const existing = await this.getSettings();

    return this.prisma.emailSettings.update({
      where: { id: existing.id },
      data: {
        ...(dto.smtpHost !== undefined && { smtpHost: dto.smtpHost }),
        ...(dto.smtpPort !== undefined && { smtpPort: dto.smtpPort }),
        ...(dto.smtpUser !== undefined && { smtpUser: dto.smtpUser }),
        ...(dto.smtpPass !== undefined && { smtpPass: dto.smtpPass }),
        ...(dto.senderName !== undefined && { senderName: dto.senderName }),
        ...(dto.encryption !== undefined && { encryption: dto.encryption }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
        ...(dto.triggers !== undefined && {
          triggers: dto.triggers as unknown as Prisma.InputJsonValue,
        }),
        ...(dto.orderConfirmedSubject !== undefined && {
          orderConfirmedSubject: dto.orderConfirmedSubject,
        }),
        ...(dto.orderConfirmedBody !== undefined && {
          orderConfirmedBody: dto.orderConfirmedBody,
        }),
        ...(dto.orderCanceledSubject !== undefined && {
          orderCanceledSubject: dto.orderCanceledSubject,
        }),
        ...(dto.orderCanceledBody !== undefined && {
          orderCanceledBody: dto.orderCanceledBody,
        }),
      },
    });
  }

  private createTransporter(settings: EmailSettings) {
    const isSSL =
      settings.encryption === "SSL" || Number(settings.smtpPort) === 465;

    return nodemailer.createTransport({
      host: settings.smtpHost || "smtp.gmail.com",
      port: Number(settings.smtpPort) || 465,
      secure: isSSL,
      auth: {
        user: settings.smtpUser || undefined,
        pass: settings.smtpPass || undefined,
      },
      tls: {
        rejectUnauthorized: false,
      },
    });
  }

  /**
   * Helper to resolve the logo file and prepare inline CID or URL
   */
  private async resolveLogo(settings: EmailSettings): Promise<EmailLogoResult> {
    let logoPath: string | null = settings.logoUrl;

    if (!logoPath) {
      try {
        const globalSettings = await this.prisma.globalSettings.findUnique({
          where: { id: 1 },
        });
        logoPath =
          globalSettings?.header_logo || globalSettings?.primary_logo || "";
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Could not load globalSettings for logo: ${errMsg}`);
      }
    }

    const attachments: Array<{
      filename: string;
      path: string;
      cid: string;
    }> = [];
    let logoHtml = "";

    if (logoPath) {
      let isFileFound = false;

      // Check if it is a relative local path on disk
      if (!logoPath.startsWith("http://") && !logoPath.startsWith("https://")) {
        const relativeClean = logoPath.startsWith("/")
          ? logoPath.slice(1)
          : logoPath;
        const diskPath = path.join(process.cwd(), "public", relativeClean);

        if (fs.existsSync(diskPath)) {
          attachments.push({
            filename: path.basename(diskPath),
            path: diskPath,
            cid: "shop_logo_header",
          });
          logoHtml = `<img src="cid:shop_logo_header" alt="${settings.senderName || "Store Logo"}" style="max-height: 52px; max-width: 220px; width: auto; height: auto; display: block; margin: 0 auto; object-fit: contain;" />`;
          isFileFound = true;
        }
      }

      if (!isFileFound) {
        if (logoPath.startsWith("http://") || logoPath.startsWith("https://")) {
          logoHtml = `<img src="${logoPath}" alt="${settings.senderName || "Store Logo"}" style="max-height: 52px; max-width: 220px; width: auto; height: auto; display: block; margin: 0 auto; object-fit: contain;" />`;
        }
      }
    }

    if (!logoHtml) {
      logoHtml = `<div style="font-size: 24px; font-weight: 800; color: #003032; text-align: center; letter-spacing: -0.5px;">${settings.senderName || "Overseas Products"}</div>`;
    }

    return { logoHtml, attachments };
  }

  /**
   * Build modern, responsive, spam-score-optimized HTML template
   */
  private buildEmailTemplate(params: {
    shopName: string;
    logoHtml: string;
    badgeType: "confirmed" | "canceled" | "test";
    clientName: string;
    orderNumber?: string;
    totalAmount?: string;
    estimatedDelivery?: string;
    bodyContent: string;
    contactEmail?: string;
  }): string {
    const {
      shopName,
      logoHtml,
      badgeType,
      orderNumber,
      totalAmount,
      estimatedDelivery,
      bodyContent,
      contactEmail,
    } = params;

    let badgeHtml = "";
    if (badgeType === "confirmed") {
      badgeHtml = `
        <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 16px 20px; text-align: center;">
          <span style="display: inline-block; font-size: 16px; font-weight: 700; color: #16a34a; letter-spacing: 0.2px;">
            ✓ Order Confirmed
          </span>
          <div style="font-size: 13px; color: #4b5563; margin-top: 4px;">
            Thank you for shopping with us! Your order is being processed.
          </div>
        </div>
      `;
    } else if (badgeType === "canceled") {
      badgeHtml = `
        <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; padding: 16px 20px; text-align: center;">
          <span style="display: inline-block; font-size: 16px; font-weight: 700; color: #dc2626; letter-spacing: 0.2px;">
            ✕ Order Canceled
          </span>
          <div style="font-size: 13px; color: #4b5563; margin-top: 4px;">
            Your order has been canceled. Please contact us if you need assistance.
          </div>
        </div>
      `;
    } else {
      badgeHtml = `
        <div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 16px 20px; text-align: center;">
          <span style="display: inline-block; font-size: 16px; font-weight: 700; color: #2563eb; letter-spacing: 0.2px;">
            ✓ SMTP Configuration Verified
          </span>
          <div style="font-size: 13px; color: #4b5563; margin-top: 4px;">
            Your custom email notification system is working perfectly.
          </div>
        </div>
      `;
    }

    let orderSummaryHtml = "";
    if (orderNumber) {
      orderSummaryHtml = `
        <tr>
          <td style="padding: 10px 30px 10px;">
            <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 20px;">
              <tr>
                <td>
                  <table width="100%" border="0" cellspacing="0" cellpadding="0">
                    <tr>
                      <td style="font-size: 13px; color: #64748b; font-weight: 600;">Order Number:</td>
                      <td align="right" style="font-size: 14px; color: #0f172a; font-weight: 700;">#${orderNumber}</td>
                    </tr>
                    ${
                      totalAmount
                        ? `
                    <tr>
                      <td style="font-size: 13px; color: #64748b; font-weight: 600; padding-top: 10px;">Total Amount:</td>
                      <td align="right" style="font-size: 15px; color: #2563eb; font-weight: 700; padding-top: 10px;">${totalAmount} BDT</td>
                    </tr>
                    `
                        : ""
                    }
                    ${
                      estimatedDelivery
                        ? `
                    <tr>
                      <td style="font-size: 13px; color: #64748b; font-weight: 600; padding-top: 10px;">Estimated Delivery:</td>
                      <td align="right" style="font-size: 13px; color: #334155; font-weight: 600; padding-top: 10px;">${estimatedDelivery}</td>
                    </tr>
                    `
                        : ""
                    }
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `;
    }

    const formattedParagraphs = bodyContent
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map(
        (line) =>
          `<p style="margin: 0 0 12px 0; font-size: 15px; line-height: 1.7; color: #334155;">${line}</p>`,
      )
      .join("");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="x-ua-compatible" content="ie=edge">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${shopName} Notification</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f4f6f9; padding: 35px 15px;">
    <tr>
      <td align="center">
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 580px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05); border: 1px solid #eef2f6;">
          <!-- Top Header / Logo -->
          <tr>
            <td align="center" style="padding: 32px 24px 20px; border-bottom: 1px solid #f1f5f9; background-color: #ffffff;">
              ${logoHtml}
            </td>
          </tr>

          <!-- Status Banner -->
          <tr>
            <td style="padding: 24px 30px 10px;">
              ${badgeHtml}
            </td>
          </tr>

          <!-- Order Summary Card -->
          ${orderSummaryHtml}

          <!-- Message Body Content -->
          <tr>
            <td style="padding: 16px 30px 24px;">
              <div style="background-color: #ffffff; padding: 4px 0;">
                ${formattedParagraphs}
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8fafc; padding: 24px 30px; border-top: 1px solid #eef2f6; text-align: center; font-size: 12px; line-height: 1.6; color: #64748b;">
              <p style="margin: 0 0 6px 0; font-weight: 700; color: #334155; font-size: 13px;">${shopName}</p>
              ${
                contactEmail
                  ? `<p style="margin: 0 0 6px 0;">Need assistance? Email us at <a href="mailto:${contactEmail}" style="color: #2563eb; text-decoration: none; font-weight: 500;">${contactEmail}</a></p>`
                  : ""
              }
              <p style="margin: 0 0 6px 0;">© ${new Date().getFullYear()} ${shopName}. All rights reserved.</p>
              <p style="margin: 8px 0 0 0; font-size: 11px; color: #94a3b8;">This is an automated order notification. Please do not reply directly to this email.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  async sendTestEmail(dto: SendTestEmailDto) {
    const settings = await this.getSettings();

    if (!settings.smtpUser || !settings.smtpPass) {
      throw new NotFoundException(
        "SMTP credentials are incomplete. Please set your Sender Email and Password in Email Support settings.",
      );
    }

    const { logoHtml, attachments } = await this.resolveLogo(settings);
    const shopName = settings.senderName || "Overseas Products";
    const transporter = this.createTransporter(settings);

    const fromAddress = `"${shopName}" <${settings.smtpUser}>`;
    const subject =
      dto.subject || `[Test] Email Notification Test from ${shopName}`;
    const rawMessage =
      dto.message ||
      "This is a test email sent from your Overseas Products admin dashboard to verify that your email configuration is working properly.";

    const html = this.buildEmailTemplate({
      shopName,
      logoHtml,
      badgeType: "test",
      clientName: "Store Administrator",
      orderNumber: "TEST-" + Math.floor(1000 + Math.random() * 9000),
      totalAmount: "1,500",
      estimatedDelivery: "2-3 Business Days",
      bodyContent: rawMessage,
      contactEmail: settings.smtpUser,
    });

    try {
      await transporter.sendMail({
        from: fromAddress,
        replyTo: settings.smtpUser,
        to: dto.recipientEmail,
        subject,
        text: rawMessage,
        html,
        attachments,
        headers: {
          "X-Mailer": "Overseas-ECommerce-Mailer",
          "X-Auto-Response-Suppress": "OOF, AutoReply",
          "Auto-Submitted": "auto-generated",
        },
      });

      return {
        success: true,
        message: `Test email dispatched successfully to ${dto.recipientEmail}`,
      };
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String(err.message)
            : "Failed to connect to SMTP server";
      throw new BadRequestException(message);
    }
  }

  /**
   * Safely dispatch transactional email on order status change (Order Confirmed / Order Canceled)
   * This is non-blocking and will never throw errors that disrupt order processing.
   */
  async sendOrderTriggerEmail(
    event: "orderConfirmed" | "orderCanceled",
    order: OrderTriggerPayload,
  ): Promise<void> {
    try {
      const settings = await this.getSettings();

      // Check if feature is globally active
      if (!settings.isActive) {
        this.logger.debug("Email notifications disabled globally.");
        return;
      }

      // Check if trigger is enabled
      const triggers =
        (settings.triggers as unknown as EmailTriggersMap | null) || {};
      if (!triggers[event]) {
        this.logger.debug(`Trigger ${event} is disabled in Email Support.`);
        return;
      }

      // Check SMTP credentials
      if (!settings.smtpUser || !settings.smtpPass) {
        this.logger.warn(
          "Email settings: SMTP username or password missing. Skipping email.",
        );
        return;
      }

      // 🔍 Resolve customer email:
      let recipientEmail = "";

      // 1. Check if customer email was embedded in customer_note (e.g., "[EMAIL: user@example.com]")
      if (order.customer_note) {
        const match = order.customer_note.match(/\[EMAIL:\s*([^\]]+)\]/i);
        if (match && match[1]) {
          recipientEmail = match[1].trim();
        } else {
          const emailMatch = order.customer_note.match(
            /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
          );
          if (emailMatch && emailMatch[0]) {
            recipientEmail = emailMatch[0].trim();
          }
        }
      }

      // 2. Fallback to user account email if user_id is linked
      if (!recipientEmail && order.user_id) {
        const user = await this.prisma.user.findUnique({
          where: { id: order.user_id },
          select: { email: true },
        });
        if (user && user.email) {
          recipientEmail = user.email.trim();
        }
      }

      if (!recipientEmail || !recipientEmail.includes("@")) {
        const identifier = order.order_number || order.id || "Unknown";
        this.logger.log(
          `Order #${identifier}: No customer email provided. Skipping email dispatch.`,
        );
        return;
      }

      // Prepare replacement variables
      const clientName = order.customer_name || "Customer";
      const orderNumber = String(order.order_number || order.id || "");
      const shopName = settings.senderName || "Overseas Products";
      const totalAmount =
        order.total_amount_due !== undefined && order.total_amount_due !== null
          ? String(order.total_amount_due)
          : "0";
      const estimatedDelivery = order.shipping_zone_key
        ? order.shipping_zone_key.toUpperCase()
        : "2-3 Business Days";

      const replaceVariables = (str: string) => {
        if (!str) return "";
        return str
          .replace(/{Client Name}/g, clientName)
          .replace(/{Order Number}/g, orderNumber)
          .replace(/{Shop Name}/g, shopName)
          .replace(/{Total Amount}/g, totalAmount)
          .replace(/{Estimated Delivery}/g, estimatedDelivery);
      };

      let subject = "";
      let rawBody = "";

      if (event === "orderConfirmed") {
        subject = replaceVariables(
          settings.orderConfirmedSubject ||
            "Your Order #{Order Number} has been confirmed - {Shop Name}",
        );
        rawBody = replaceVariables(
          settings.orderConfirmedBody || DEFAULT_CONFIRMED_BODY,
        );
      } else {
        subject = replaceVariables(
          settings.orderCanceledSubject ||
            "Your Order #{Order Number} has been canceled - {Shop Name}",
        );
        rawBody = replaceVariables(
          settings.orderCanceledBody || DEFAULT_CANCELED_BODY,
        );
      }

      const { logoHtml, attachments } = await this.resolveLogo(settings);

      const html = this.buildEmailTemplate({
        shopName,
        logoHtml,
        badgeType: event === "orderConfirmed" ? "confirmed" : "canceled",
        clientName,
        orderNumber,
        totalAmount,
        estimatedDelivery,
        bodyContent: rawBody,
        contactEmail: settings.smtpUser || undefined,
      });

      const transporter = this.createTransporter(settings);
      const fromAddress = `"${shopName}" <${settings.smtpUser || ""}>`;

      await transporter.sendMail({
        from: fromAddress,
        replyTo: settings.smtpUser || undefined,
        to: recipientEmail,
        subject,
        text: rawBody,
        html,
        attachments,
        headers: {
          "X-Mailer": "Overseas-ECommerce-Mailer",
          "X-Auto-Response-Suppress": "OOF, AutoReply",
          "Auto-Submitted": "auto-generated",
          "X-Entity-Ref-ID": orderNumber || String(Date.now()),
        },
      });

      this.logger.log(
        `✅ Email for ${event} sent successfully to ${recipientEmail} for Order #${orderNumber}`,
      );
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String(err.message)
            : String(err);
      const identifier = order?.order_number || order?.id || "Unknown";
      this.logger.error(
        `❌ Failed to send ${event} email for order #${identifier}: ${errorMessage}`,
      );
    }
  }
}
