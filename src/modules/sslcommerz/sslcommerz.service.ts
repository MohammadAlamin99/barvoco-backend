import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import axios from "axios";
import { Request, Response } from "express";
import { PrismaService } from "src/prisma/prisma.service";
import { NotificationService } from "src/modules/notification/notification.service";
import {
  InitSslCommerzPaymentDto,
  TestSslCommerzConnectionDto,
} from "./dto/init-sslcommerz.dto";
import { SslCommerzCallbackDto } from "./dto/sslcommerz-callback.dto";
import {
  SslCommerzConfig,
  SslCommerzSessionResponse,
  SslCommerzTransactionQueryResponse,
  SslCommerzValidationResponse,
} from "./interfaces/sslcommerz.interface";

@Injectable()
export class SslCommerzService {
  private readonly logger = new Logger(SslCommerzService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Fetches the dynamic SSLCommerz configuration from the database.
   */
  async getConfig(): Promise<SslCommerzConfig> {
    const settings = await this.prisma.paymentSettings.findFirst({
      where: { id: 1 },
    });

    return {
      isEnabled: Boolean(
        settings?.online_payment_enabled && settings?.sslcommerz_enabled,
      ),
      storeId: (settings?.sslcommerz_store_id || "").trim(),
      storePassword: (settings?.sslcommerz_store_password || "").trim(),
      isLive: Boolean(settings?.sslcommerz_is_live),
      successUrl: settings?.sslcommerz_success_url,
      failUrl: settings?.sslcommerz_fail_url,
      cancelUrl: settings?.sslcommerz_cancel_url,
      ipnUrl: settings?.sslcommerz_ipn_url,
    };
  }

  /**
   * Returns base URLs based on whether Live mode is enabled or Sandbox mode is active.
   */
  private getBaseUrl(isLive: boolean): string {
    return isLive
      ? "https://securepay.sslcommerz.com"
      : "https://sandbox.sslcommerz.com";
  }

  /**
   * Resolves the backend base URL for callbacks.
   */
  private getBackendBaseUrl(req?: Request): string {
    const envBackendUrl =
      this.configService.get<string>("BACKEND_URL") || process.env.BACKEND_URL;
    if (envBackendUrl) {
      return envBackendUrl.replace(/\/+$/, "");
    }

    if (req) {
      const proto =
        (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
      const host =
        (req.headers["x-forwarded-host"] as string) || req.get("host");
      if (host) {
        return `${proto}://${host}`.replace(/\/+$/, "");
      }
    }

    const port =
      this.configService.get<string>("PORT") || process.env.PORT || "8082";
    return `http://localhost:${port}`;
  }

  /**
   * Resolves the frontend base URL for user redirects.
   */
  private getFrontendBaseUrl(fallbackOrigin?: string): string {
    if (fallbackOrigin && fallbackOrigin.startsWith("http")) {
      return fallbackOrigin.replace(/\/+$/, "");
    }

    const raw =
      this.configService.get<string>("FRONTEND_URL") ||
      process.env.FRONTEND_URL ||
      "http://localhost:3000";
    return raw.split(",")[0].trim().replace(/\/+$/, "");
  }

  /**
   * Initiates an SSLCommerz payment session for an order.
   */
  async initiatePayment(
    dto: InitSslCommerzPaymentDto,
    originHeader?: string,
    req?: Request,
  ) {
    const config = await this.getConfig();

    if (!config.isEnabled) {
      throw new BadRequestException(
        "SSLCommerz payment gateway is currently disabled. Please contact the store administrator.",
      );
    }

    if (!config.storeId || !config.storePassword) {
      throw new BadRequestException(
        "SSLCommerz credentials are not configured yet in the admin dashboard.",
      );
    }

    // 1. Locate the order (by UUID id, order_number, or invoice_number)
    const whereConditions: Prisma.OrdersWhereInput[] = [
      { order_number: dto.orderId },
      { invoice_number: dto.orderId },
    ];

    if (this.isValidUuid(dto.orderId)) {
      whereConditions.push({ id: dto.orderId });
    }

    const order = await this.prisma.orders.findFirst({
      where: {
        OR: whereConditions,
      },
      include: {
        order_items: true,
      },
    });

    if (!order) {
      throw new NotFoundException(
        `Order not found with identifier: ${dto.orderId}`,
      );
    }

    if (order.payment_status === PaymentStatus.PAID) {
      throw new BadRequestException(
        "This order has already been paid successfully.",
      );
    }

    const payableAmount = Number(order.total_amount_due);
    if (!payableAmount || payableAmount <= 0) {
      throw new BadRequestException(
        "Payable order amount must be greater than zero.",
      );
    }

    // 2. Generate unique merchant transaction ID
    const sanitizedInvoice = (order.invoice_number || order.id.slice(0, 8))
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase();
    const timestampSuffix = Date.now().toString().slice(-7);
    const tran_id = `SSLC_${sanitizedInvoice}_${timestampSuffix}`.slice(0, 30);

    // 3. Callback URLs
    const backendBase = this.getBackendBaseUrl(req);
    const frontendBase = this.getFrontendBaseUrl(
      dto.frontendRedirectUrl || originHeader,
    );
    const success_url =
      config.successUrl || `${backendBase}/api/v1/sslcommerz/success`;
    const fail_url = config.failUrl || `${backendBase}/api/v1/sslcommerz/fail`;
    const cancel_url =
      config.cancelUrl || `${backendBase}/api/v1/sslcommerz/cancel`;
    const ipn_url = config.ipnUrl || `${backendBase}/api/v1/sslcommerz/ipn`;

    // 4. Resolve customer details
    const customerName = (
      dto.customerName ||
      order.customer_name ||
      "Valued Customer"
    ).trim();
    const customerPhone = (
      dto.customerPhone ||
      order.customer_phone ||
      "01700000000"
    ).trim();
    const customerEmail = (
      dto.customerEmail || `customer_${customerPhone}@barvoco.com`
    ).trim();
    const customerAddress = (
      dto.customerAddress ||
      order.customer_address ||
      "Dhaka, Bangladesh"
    ).trim();
    const customerCity = (order.shipping_zone_key || "Dhaka").trim();

    // 5. Product info
    const productName =
      order.order_items && order.order_items.length > 0
        ? `Order #${order.invoice_number || order.id.slice(0, 8)} (${order.order_items.length} items)`
        : `Order #${order.invoice_number || order.id.slice(0, 8)}`;

    // 6. Record transaction in database
    await this.prisma.paymentTransaction.upsert({
      where: { transaction_id: tran_id },
      update: {
        status: "INITIATED",
        amount: order.total_amount_due,
        currency: "BDT",
        gateway: "SSLCOMMERZ",
      },
      create: {
        order_id: order.id,
        transaction_id: tran_id,
        gateway: "SSLCOMMERZ",
        amount: order.total_amount_due,
        currency: "BDT",
        status: "INITIATED",
      },
    });

    // 7. Construct payload for SSLCommerz
    const baseUrl = this.getBaseUrl(config.isLive);
    const sessionApiUrl = `${baseUrl}/gwprocess/v4/api.php`;

    const postParams = new URLSearchParams({
      store_id: config.storeId,
      store_passwd: config.storePassword,
      total_amount: payableAmount.toFixed(2),
      currency: "BDT",
      tran_id: tran_id,
      success_url: success_url,
      fail_url: fail_url,
      cancel_url: cancel_url,
      ipn_url: ipn_url,
      multi_card_name: "",
      allowed_bin: "",
      emi_option: "0",
      cus_name: customerName,
      cus_email: customerEmail,
      cus_add1: customerAddress,
      cus_city: customerCity,
      cus_state: customerCity,
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      cus_phone: customerPhone,
      shipping_method: "Courier",
      num_of_item: String(order.order_items.length || 1),
      product_name: productName,
      product_category: "Ecommerce",
      product_profile: "general",
      ship_name: customerName,
      ship_add1: customerAddress,
      ship_city: customerCity,
      ship_postcode: "1000",
      ship_country: "Bangladesh",
      value_a: order.id,
      value_b: dto.frontendRedirectUrl || originHeader || frontendBase,
      value_c: order.invoice_number || "",
      value_d: "barvoco",
    });

    this.logger.log(
      `Initiating SSLCommerz payment for Order: ${order.id}, TranID: ${tran_id}, Mode: ${config.isLive ? "LIVE" : "SANDBOX"}`,
    );

    try {
      const response = await axios.post<SslCommerzSessionResponse>(
        sessionApiUrl,
        postParams.toString(),
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          timeout: 20000,
        },
      );

      const resData = response.data;

      if (resData.status === "SUCCESS" && resData.GatewayPageURL) {
        return {
          success: true,
          gatewayUrl: resData.GatewayPageURL,
          sessionKey: resData.sessionkey,
          transactionId: tran_id,
          orderId: order.id,
          orderInvoice: order.invoice_number,
          amount: payableAmount,
          currency: "BDT",
          isLive: config.isLive,
        };
      }

      // If SSLCommerz returned FAILED
      const errorMsg =
        resData.failedreason ||
        "SSLCommerz gateway session initiation rejected.";
      this.logger.error(`SSLCommerz Session Failed: ${errorMsg}`);

      await this.prisma.paymentTransaction.updateMany({
        where: { transaction_id: tran_id },
        data: {
          status: "FAILED",
          raw_response: resData as unknown as Prisma.InputJsonValue,
        },
      });

      throw new BadRequestException(`SSLCommerz Error: ${errorMsg}`);
    } catch (err: unknown) {
      if (
        err instanceof BadRequestException ||
        err instanceof NotFoundException
      ) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      this.logger.error(`SSLCommerz Network/API Error: ${message}`, stack);
      throw new InternalServerErrorException(
        `Unable to reach SSLCommerz server: ${message}`,
      );
    }
  }

  /**
   * Validates a transaction with SSLCommerz server validation API.
   */
  async validatePayment(
    valId: string,
  ): Promise<{ isValid: boolean; data: SslCommerzValidationResponse }> {
    if (!valId) {
      return {
        isValid: false,
        data: { status: "INVALID", error: "Missing val_id parameter" },
      };
    }

    const config = await this.getConfig();
    const baseUrl = this.getBaseUrl(config.isLive);
    const validatorUrl = `${baseUrl}/validator/api/validationserverAPI.php`;

    try {
      const response = await axios.get<SslCommerzValidationResponse>(
        validatorUrl,
        {
          params: {
            val_id: valId,
            store_id: config.storeId,
            store_passwd: config.storePassword,
            format: "json",
          },
          timeout: 15000,
        },
      );

      const data = response.data;
      const isValid = data.status === "VALID" || data.status === "VALIDATED";

      return { isValid, data };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(`SSLCommerz Validator API Error: ${message}`, stack);
      return {
        isValid: false,
        data: { status: "ERROR", error: message },
      };
    }
  }

  /**
   * Handles SSLCommerz Success callback from customer redirection.
   */
  async handleSuccess(body: SslCommerzCallbackDto, res: Response) {
    this.logger.log(
      `Received SSLCommerz success callback for TranID: ${body.tran_id}, ValID: ${body.val_id}`,
    );

    const valId = body.val_id;
    const tranId = body.tran_id;
    const customRedirect = body.value_b;
    const frontendBase = this.getFrontendBaseUrl(customRedirect);

    if (!valId || !tranId) {
      const failRedirect = `${frontendBase}/order-failed?error=Missing+transaction+identifiers`;
      return res.redirect(failRedirect);
    }

    // 1. Validate with SSLCommerz server
    const validation = await this.validatePayment(valId);

    if (!validation.isValid) {
      this.logger.warn(
        `Payment validation failed for TranID: ${tranId}, ValID: ${valId}. Status: ${validation.data.status}`,
      );

      await this.prisma.paymentTransaction.updateMany({
        where: { transaction_id: tranId },
        data: {
          status: "FAILED",
          val_id: valId,
          raw_response: validation.data as unknown as Prisma.InputJsonValue,
        },
      });

      const failUrl = `${frontendBase}/order?payment=failed&tran_id=${tranId}&error=Validation+failed`;
      return res.redirect(failUrl);
    }

    const valData = validation.data;
    const orderId = body.value_a || valData.value_a;

    // 2. Find transaction and associated order
    const existingTx = await this.prisma.paymentTransaction.findUnique({
      where: { transaction_id: tranId },
      include: { order: true },
    });

    const targetOrderId = existingTx?.order_id || orderId;

    if (!targetOrderId) {
      this.logger.error(
        `Could not resolve order ID for verified transaction: ${tranId}`,
      );
      return res.redirect(
        `${frontendBase}/thank_you?tran_id=${tranId}&warning=Order+association+pending`,
      );
    }

    // 3. Atomically update transaction and order
    await this.prisma.$transaction(async (tx) => {
      await tx.paymentTransaction.upsert({
        where: { transaction_id: tranId },
        update: {
          status: "VALID",
          val_id: valId,
          bank_tran_id: valData.bank_tran_id || body.bank_tran_id,
          card_type: valData.card_type || body.card_type,
          card_brand: valData.card_brand || body.card_brand,
          card_issuer: valData.card_issuer || body.card_issuer,
          risk_level: valData.risk_level ? Number(valData.risk_level) : 0,
          raw_response: valData as unknown as Prisma.InputJsonValue,
        },
        create: {
          order_id: targetOrderId,
          transaction_id: tranId,
          gateway: "SSLCOMMERZ",
          amount: new Prisma.Decimal(valData.amount || body.amount || "0"),
          currency: valData.currency_type || body.currency || "BDT",
          status: "VALID",
          val_id: valId,
          bank_tran_id: valData.bank_tran_id || body.bank_tran_id,
          card_type: valData.card_type || body.card_type,
          card_brand: valData.card_brand || body.card_brand,
          card_issuer: valData.card_issuer || body.card_issuer,
          raw_response: valData as unknown as Prisma.InputJsonValue,
        },
      });

      // Update Order to PAID and PENDING (now moves into active Pending orders!)
      const currentOrder = await tx.orders.findUnique({
        where: { id: targetOrderId },
        select: {
          id: true,
          order_number: true,
          customer_name: true,
          customer_phone: true,
          total_amount_due: true,
          notes: true,
          payment_status: true,
        },
      });

      const paymentNote = `[SSLCommerz Paid: ${new Date().toISOString()} | Tran: ${tranId} | Bank: ${valData.bank_tran_id || body.bank_tran_id || "N/A"} | Method: ${valData.card_type || body.card_type || "Online"}]`;
      const combinedNotes = currentOrder?.notes
        ? `${currentOrder.notes}\n${paymentNote}`
        : paymentNote;

      await tx.orders.update({
        where: { id: targetOrderId },
        data: {
          status: OrderStatus.PENDING,
          payment_status: PaymentStatus.PAID,
          payment_method: PaymentMethod.SSLCOMMERZ,
          notes: combinedNotes,
        },
      });

      // Cleanup incomplete orders for this customer now that payment succeeded
      if (currentOrder?.customer_phone) {
        await tx.incompleteOrder.deleteMany({
          where: { customer_phone: currentOrder.customer_phone },
        });
      }
    });

    this.logger.log(
      `Order ${targetOrderId} marked as PAID via SSLCommerz (TranID: ${tranId})`,
    );

    // Notify admin that the order was paid and confirmed!
    try {
      const confirmedOrder = await this.prisma.orders.findUnique({
        where: { id: targetOrderId },
        select: {
          customer_name: true,
          order_number: true,
          total_amount_due: true,
        },
      });
      if (confirmedOrder) {
        await this.notificationService.notifyOrderCreated(
          confirmedOrder.customer_name,
          confirmedOrder.order_number,
          confirmedOrder.total_amount_due.toString(),
        );
      }
    } catch (notifyErr) {
      this.logger.warn(`Failed to send order notification: ${notifyErr}`);
    }

    // 4. Redirect to Frontend Order Confirmation Page
    const resolvedRedirect = body.value_b || valData.value_b;
    const finalFrontendBase = this.getFrontendBaseUrl(resolvedRedirect);
    const finalRedirectUrl =
      resolvedRedirect && resolvedRedirect.includes("/thank_you")
        ? `${resolvedRedirect}${resolvedRedirect.includes("?") ? "&" : "?"}orderId=${targetOrderId}&tran_id=${tranId}&status=success`
        : `${finalFrontendBase}/thank_you?orderId=${targetOrderId}&tran_id=${tranId}`;

    return res.redirect(finalRedirectUrl);
  }

  /**
   * Handles SSLCommerz Failure callback.
   * Converts unpaid online order into an Incomplete Order and restores stock.
   */
  async handleFailure(body: SslCommerzCallbackDto, res: Response) {
    const tranId = body.tran_id;
    const orderId = body.value_a;
    const frontendBase = this.getFrontendBaseUrl(body.value_b);
    const reason = body.error || "Payment failed or was declined by bank.";

    this.logger.warn(
      `SSLCommerz payment failed for TranID: ${tranId}, Order: ${orderId}, Reason: ${reason}`,
    );

    if (tranId) {
      await this.prisma.paymentTransaction.updateMany({
        where: { transaction_id: tranId },
        data: {
          status: "FAILED",
          raw_response: body as unknown as Prisma.InputJsonValue,
        },
      });
    }

    if (orderId) {
      await this.moveUnpaidOrderToIncomplete(
        orderId,
        `Payment failed: ${reason}`,
      );
    }

    const redirectUrl = `${frontendBase}/order?payment=failed&tran_id=${tranId || ""}&reason=${encodeURIComponent(reason)}`;

    return res.redirect(redirectUrl);
  }

  /**
   * Handles SSLCommerz Cancel callback.
   * Converts unpaid online order into an Incomplete Order and restores stock.
   */
  async handleCancel(body: SslCommerzCallbackDto, res: Response) {
    const tranId = body.tran_id;
    const orderId = body.value_a;
    const frontendBase = this.getFrontendBaseUrl(body.value_b);

    this.logger.log(
      `SSLCommerz payment canceled by user for TranID: ${tranId}, Order: ${orderId}`,
    );

    if (tranId) {
      await this.prisma.paymentTransaction.updateMany({
        where: { transaction_id: tranId },
        data: {
          status: "CANCELLED",
          raw_response: body as unknown as Prisma.InputJsonValue,
        },
      });
    }

    if (orderId) {
      await this.moveUnpaidOrderToIncomplete(
        orderId,
        "Customer canceled payment",
      );
    }

    const redirectUrl = `${frontendBase}/order?payment=cancel&tran_id=${tranId || ""}`;

    return res.redirect(redirectUrl);
  }

  /**
   * Helper: Moves an unpaid online order to Incomplete Orders, restores stock, and deletes from orders.
   */
  private async moveUnpaidOrderToIncomplete(orderId: string, reason: string) {
    try {
      const orderToCancel = await this.prisma.orders.findUnique({
        where: { id: orderId },
        include: { order_items: true },
      });

      if (
        !orderToCancel ||
        orderToCancel.payment_status !== PaymentStatus.UNPAID ||
        (orderToCancel.status !== OrderStatus.ON_HOLD &&
          orderToCancel.status !== OrderStatus.PENDING)
      ) {
        return;
      }

      await this.prisma.$transaction(async (tx) => {
        // 1. Ensure customer exists in Incomplete Orders
        const noteTag = `\n[Payment Issue: ${reason}]`;
        const fullAddress = orderToCancel.customer_address
          ? `${orderToCancel.customer_address.replace(/\n\[Payment Issue:.*?\]/g, "")}${noteTag}`
          : noteTag.trim();

        const existingIncomplete = await tx.incompleteOrder.findFirst({
          where: { customer_phone: orderToCancel.customer_phone },
        });

        if (existingIncomplete) {
          await tx.incompleteOrder.update({
            where: { id: existingIncomplete.id },
            data: {
              customer_address: existingIncomplete.customer_address
                ? `${existingIncomplete.customer_address.replace(/\n\[Payment Issue:.*?\]/g, "")}${noteTag}`
                : noteTag.trim(),
              source: "sslcommerz_unpaid",
              total_amount: orderToCancel.total_amount_due,
              updated_at: new Date(),
            },
          });
        } else {
          await tx.incompleteOrder.create({
            data: {
              user_id: orderToCancel.user_id,
              customer_name: orderToCancel.customer_name,
              customer_phone: orderToCancel.customer_phone,
              customer_address: fullAddress,
              cart_items: orderToCancel.order_items.map((i) => ({
                productId: i.product_id,
                variantId: i.variant_id,
                quantity: i.quantity,
                unitPrice: Number(i.unit_price),
                productName: i.product_name,
              })),
              total_amount: orderToCancel.total_amount_due,
              source: "sslcommerz_unpaid",
            },
          });
        }

        // 2. Restore inventory stock back
        for (const item of orderToCancel.order_items) {
          if (item.variant_id) {
            await tx.productVariants.update({
              where: { id: item.variant_id },
              data: { stock: { increment: item.quantity } },
            });
          } else if (item.product_id) {
            await tx.products.update({
              where: { id: item.product_id },
              data: { quantity: { increment: item.quantity } },
            });
          }
        }

        // 3. Delete from orders table so it doesn't linger in orders
        await tx.orders.delete({
          where: { id: orderId },
        });
      });

      this.logger.log(
        `Moved unpaid order ${orderId} to Incomplete Orders (${reason}) and restored inventory stock.`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Failed to move unpaid order ${orderId} to Incomplete Orders: ${msg}`,
      );
    }
  }

  /**
   * Handles SSLCommerz Instant Payment Notification (IPN) webhook.
   */
  async handleIpn(body: SslCommerzCallbackDto) {
    this.logger.log(`Processing IPN for TranID: ${body.tran_id}`);

    const valId = body.val_id;
    const tranId = body.tran_id;

    if (!valId || !tranId) {
      return { success: false, message: "Missing val_id or tran_id" };
    }

    // 1. Validate payment
    const validation = await this.validatePayment(valId);
    if (!validation.isValid) {
      this.logger.warn(`IPN Validation failed for val_id: ${valId}`);
      await this.prisma.paymentTransaction.updateMany({
        where: { transaction_id: tranId },
        data: {
          status: "FAILED",
          val_id: valId,
          raw_response: validation.data as unknown as Prisma.InputJsonValue,
        },
      });
      return { success: false, message: "Validation failed" };
    }

    const valData = validation.data;
    const targetOrderId = body.value_a || valData.value_a;

    // 2. Locate or update order
    let orderId = targetOrderId;
    if (!orderId) {
      const txRecord = await this.prisma.paymentTransaction.findUnique({
        where: { transaction_id: tranId },
      });
      orderId = txRecord?.order_id;
    }

    if (!orderId) {
      this.logger.error(`IPN: No order found for transaction ${tranId}`);
      return { success: false, message: "Order not found" };
    }

    // 3. Update transaction & order idempotently
    await this.prisma.$transaction(async (tx) => {
      await tx.paymentTransaction.upsert({
        where: { transaction_id: tranId },
        update: {
          status: "VALID",
          val_id: valId,
          bank_tran_id: valData.bank_tran_id,
          card_type: valData.card_type,
          card_brand: valData.card_brand,
          card_issuer: valData.card_issuer,
          risk_level: valData.risk_level ? Number(valData.risk_level) : 0,
          raw_response: valData as unknown as Prisma.InputJsonValue,
        },
        create: {
          order_id: orderId,
          transaction_id: tranId,
          gateway: "SSLCOMMERZ",
          amount: new Prisma.Decimal(valData.amount || "0"),
          currency: valData.currency_type || "BDT",
          status: "VALID",
          val_id: valId,
          bank_tran_id: valData.bank_tran_id,
          card_type: valData.card_type,
          card_brand: valData.card_brand,
          card_issuer: valData.card_issuer,
          raw_response: valData as unknown as Prisma.InputJsonValue,
        },
      });

      // Update Order if not yet marked as PAID
      const currentOrder = await tx.orders.findUnique({
        where: { id: orderId },
        select: { payment_status: true, notes: true },
      });

      if (currentOrder && currentOrder.payment_status !== PaymentStatus.PAID) {
        const ipnNote = `[SSLCommerz IPN Paid: ${new Date().toISOString()} | Tran: ${tranId} | Bank: ${valData.bank_tran_id || "N/A"}]`;
        await tx.orders.update({
          where: { id: orderId },
          data: {
            payment_status: PaymentStatus.PAID,
            payment_method: PaymentMethod.SSLCOMMERZ,
            notes: currentOrder.notes
              ? `${currentOrder.notes}\n${ipnNote}`
              : ipnNote,
          },
        });
      }
    });

    return {
      success: true,
      message: "IPN verified and order updated successfully",
    };
  }

  /**
   * Queries transaction status by merchant transaction ID (tran_id).
   */
  async queryTransaction(tranId: string) {
    const config = await this.getConfig();
    const baseUrl = this.getBaseUrl(config.isLive);
    const queryUrl = `${baseUrl}/validator/api/merchantTransIDvalidationAPI.php`;

    try {
      const response = await axios.get<SslCommerzTransactionQueryResponse>(
        queryUrl,
        {
          params: {
            tran_id: tranId,
            store_id: config.storeId,
            store_passwd: config.storePassword,
            format: "json",
          },
          timeout: 15000,
        },
      );

      const localTx = await this.prisma.paymentTransaction.findUnique({
        where: { transaction_id: tranId },
      });

      return {
        sslcommerz: response.data,
        localTransaction: localTx,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new BadRequestException(
        `Failed to query transaction from SSLCommerz: ${message}`,
      );
    }
  }

  /**
   * Tests Store ID and Store Password connectivity with SSLCommerz API.
   */
  async testConnection(dto: TestSslCommerzConnectionDto) {
    const isLive = Boolean(dto.isLive);
    const baseUrl = this.getBaseUrl(isLive);
    const sessionApiUrl = `${baseUrl}/gwprocess/v4/api.php`;

    const dummyParams = new URLSearchParams({
      store_id: dto.storeId.trim(),
      store_passwd: dto.storePassword.trim(),
      total_amount: "10.00",
      currency: "BDT",
      tran_id: `TEST_CONN_${Date.now()}`.slice(0, 30),
      success_url: "https://example.com/success",
      fail_url: "https://example.com/fail",
      cancel_url: "https://example.com/cancel",
      ipn_url: "https://example.com/ipn",
      shipping_method: "NO",
      product_name: "Test Connection",
      product_category: "General",
      product_profile: "general",
      cus_name: "Test Admin",
      cus_email: "test@example.com",
      cus_add1: "Dhaka",
      cus_city: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      cus_phone: "01700000000",
    });

    try {
      const response = await axios.post<SslCommerzSessionResponse>(
        sessionApiUrl,
        dummyParams.toString(),
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          timeout: 15000,
        },
      );

      const res = response.data;

      // If status is SUCCESS, credentials are valid!
      if (res.status === "SUCCESS") {
        return {
          success: true,
          mode: isLive ? "LIVE" : "SANDBOX",
          message:
            "SSLCommerz credentials are VALID and connection is working!",
        };
      }

      // If failed due to credentials
      const failureReason =
        res.failedreason || "Store Credential Error Or Store is Inactive";
      const isCredentialError =
        failureReason.toLowerCase().includes("credential") ||
        failureReason.toLowerCase().includes("store is inactive") ||
        failureReason.toLowerCase().includes("invalid store");

      return {
        success: false,
        mode: isLive ? "LIVE" : "SANDBOX",
        message: isCredentialError
          ? `Invalid Credentials: ${failureReason}`
          : `SSLCommerz Notice: ${failureReason}`,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        mode: isLive ? "LIVE" : "SANDBOX",
        message: `Connection failed: ${message}`,
      };
    }
  }

  /**
   * Retrieves all payment transactions recorded for a given order.
   */
  async getOrderTransactions(orderId: string) {
    const orConditions: Prisma.PaymentTransactionWhereInput[] = [
      { order: { order_number: orderId } },
      { order: { invoice_number: orderId } },
    ];

    if (this.isValidUuid(orderId)) {
      orConditions.push({ order_id: orderId });
    }

    return this.prisma.paymentTransaction.findMany({
      where: {
        OR: orConditions,
      },
      orderBy: { created_at: "desc" },
    });
  }

  /**
   * Helper to check valid UUID
   */
  private isValidUuid(id: string): boolean {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(id);
  }
}
