import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import {
  InitSslCommerzPaymentDto,
  TestSslCommerzConnectionDto,
} from "./dto/init-sslcommerz.dto";
import { SslCommerzCallbackDto } from "./dto/sslcommerz-callback.dto";
import { SslCommerzService } from "./sslcommerz.service";

@Controller("sslcommerz")
export class SslCommerzController {
  constructor(private readonly sslCommerzService: SslCommerzService) {}

  /**
   * Initialize SSLCommerz payment session for an order.
   * Returns gateway checkout URL for customer redirection.
   */
  @Post("init")
  async initiatePayment(
    @Body() dto: InitSslCommerzPaymentDto,
    @Headers("origin") origin?: string,
    @Req() req?: Request,
  ) {
    return await this.sslCommerzService.initiatePayment(dto, origin, req);
  }

  /**
   * SSLCommerz Success Callback (POST)
   * SSLCommerz posts form data to this URL upon successful payment.
   */
  @Post("success")
  async handleSuccessPost(
    @Body() body: SslCommerzCallbackDto,
    @Res() res: Response,
  ) {
    return this.sslCommerzService.handleSuccess(body, res);
  }

  /**
   * SSLCommerz Success Callback (GET fallback)
   */
  @Get("success")
  async handleSuccessGet(
    @Query() query: SslCommerzCallbackDto,
    @Res() res: Response,
  ) {
    return this.sslCommerzService.handleSuccess(query, res);
  }

  /**
   * SSLCommerz Fail Callback (POST)
   */
  @Post("fail")
  async handleFailPost(
    @Body() body: SslCommerzCallbackDto,
    @Res() res: Response,
  ) {
    return this.sslCommerzService.handleFailure(body, res);
  }

  /**
   * SSLCommerz Fail Callback (GET fallback)
   */
  @Get("fail")
  async handleFailGet(
    @Query() query: SslCommerzCallbackDto,
    @Res() res: Response,
  ) {
    return this.sslCommerzService.handleFailure(query, res);
  }

  /**
   * SSLCommerz Cancel Callback (POST)
   */
  @Post("cancel")
  async handleCancelPost(
    @Body() body: SslCommerzCallbackDto,
    @Res() res: Response,
  ) {
    return this.sslCommerzService.handleCancel(body, res);
  }

  /**
   * SSLCommerz Cancel Callback (GET fallback)
   */
  @Get("cancel")
  async handleCancelGet(
    @Query() query: SslCommerzCallbackDto,
    @Res() res: Response,
  ) {
    return this.sslCommerzService.handleCancel(query, res);
  }

  /**
   * SSLCommerz Instant Payment Notification (IPN) Webhook
   * Called in background by SSLCommerz server.
   */
  @Post("ipn")
  async handleIpn(@Body() body: SslCommerzCallbackDto) {
    return this.sslCommerzService.handleIpn(body);
  }

  /**
   * Validate payment by val_id directly
   */
  @Get("validate/:valId")
  async validatePayment(@Param("valId") valId: string) {
    return await this.sslCommerzService.validatePayment(valId);
  }

  /**
   * Query transaction details by merchant transaction ID (tran_id)
   */
  @Get("transaction/:tranId")
  async queryTransaction(@Param("tranId") tranId: string) {
    return await this.sslCommerzService.queryTransaction(tranId);
  }

  /**
   * Get all transactions for an order
   */
  @Get("order/:orderId/transactions")
  async getOrderTransactions(@Param("orderId") orderId: string) {
    return await this.sslCommerzService.getOrderTransactions(orderId);
  }

  /**
   * Test Store ID and Store Password connectivity
   */
  @Post("test-connection")
  async testConnection(@Body() dto: TestSslCommerzConnectionDto) {
    return await this.sslCommerzService.testConnection(dto);
  }
}
