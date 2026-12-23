import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  Patch,
  Param,
  Get,
  Query,
  Delete,
} from "@nestjs/common";
import { CreateOrderDto } from "./dto/create-order.dto";
import { RolesGuard } from "src/common/guards/roles.guard";
import { AuthGuard } from "@nestjs/passport";
import { OrdersWriteService } from "./services/orders.write.service";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { UpdateOrderDto } from "./dto/update-order.dto";
import { OrdersUpdateService } from "./services/order.update.service";
import { OrderQuery } from "src/@types/order-query.type";
import { OrdersReadService } from "./services/order.read.service";
import { InvoiceEditService } from "./services/invoice-edit.service";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";
import { GeographySyncService } from "./services/geography-sync.service";
import { CourierService } from "./services/courier.service";
import { OrdersCacheService } from "./services/orders-cache.service";
import { OptionalJwtAuthGuard } from "../cart/optional-auth.guard";
import { OrdersDeleteService } from "./services/order.delete.service";

// Routes that REQUIRE login — req.user is always present here.
interface AuthenticatedRequest extends Request {
  user: {
    id: string;
  };
}

// Routes that allow guest access (OptionalJwtAuthGuard) — req.user may be null.
interface OptionallyAuthenticatedRequest extends Request {
  user: {
    id: string;
    role?: UserRole;
  } | null;
}

@Controller("orders")
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersWriteService,
    private readonly ordersUpdateService: OrdersUpdateService,
    private readonly ordersReadService: OrdersReadService,
    private readonly invoiceEditService: InvoiceEditService,
    private readonly courierService: CourierService,
    private readonly geographySyncService: GeographySyncService,
    private readonly ordersCacheService: OrdersCacheService,
    private readonly ordersDeleteService: OrdersDeleteService,
  ) {}

  // create order (guest checkout supported — login optional)
  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  async create(
    @Body() createOrderDto: CreateOrderDto,
    @Req() req: OptionallyAuthenticatedRequest,
  ) {
    const userId = req.user?.id ?? null;
    const result = await this.ordersService.createOrder(userId, createOrderDto);
    // Always clear order list cache so latest orders appear immediately
    await this.ordersCacheService.clearOrdersCache(userId ?? undefined);
    return result;
  }

  // update order
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("order_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async update(
    @Param("id") id: string,
    @Body() updateOrderDto: UpdateOrderDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const result = await this.ordersUpdateService.updateOrderStatus(
      id,
      updateOrderDto,
      req.user.id,
    );
    await this.ordersCacheService.clearOrdersCache();
    return result;
  }

  @Get("my-orders")
  @UseGuards(AuthGuard("jwt"))
  async getMyOrders(
    @Req() req: AuthenticatedRequest,
    @Query() query: OrderQuery,
  ) {
    const userId = req.user.id;
    return this.ordersReadService.findCustomerOrders(userId, query);
  }

  /**
   * 🔄 1. Courier Geography Sync (Pathao, RedX list load kora)
   * POST /orders/courier/sync/:provider
   */
  @Post("courier/sync/:provider")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("order_view") // Ba alada permission
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async syncGeography(@Param("provider") provider: string) {
    if (provider.toLowerCase() === "pathao") {
      return await this.geographySyncService.syncPathaoCities();
    }
    if (provider.toLowerCase() === "redx") {
      return await this.geographySyncService.syncRedXAreas();
    }
    if (
      provider.toLowerCase() === "carrybee" ||
      provider.toLowerCase() === "edesh"
    ) {
      return await this.geographySyncService.syncCarrybeeAreas();
    }
    return { message: "Provider not supported for sync" };
  }

  /**
   * 🚀 2. Manual Courier Booking Retry
   * POST /orders/:id/courier-book
   */
  @Post(":id/courier-book")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("order_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async manualCourierBook(
    @Param("id") id: string,
    @Body("courierName") courierName: string,
    @Req() req: AuthenticatedRequest,
  ) {
    // Jodi auto booking fail kore, admin manually ekhane click korle booking hobe
    return await this.ordersUpdateService.retryCourierBooking(
      id,
      courierName,
      req.user.id,
    );
  }

  // get all orders
  @Get()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @CheckPermissions("order_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async findAll(@Query() query: OrderQuery) {
    return await this.ordersReadService.findAll(query);
  }
  /**
   * Edit invoice details (Change quantities, address, etc.)
   * Includes automated inventory adjustment logic
   */
  @Patch(":id/invoice-edit")
  @UseGuards(OptionalJwtAuthGuard)
  async editInvoice(
    @Param("id") id: string,
    @Body() editDto: any,
    @Req() req: OptionallyAuthenticatedRequest,
  ) {
    const userId = req.user?.id ?? null;
    const isPrivileged =
      req.user?.role === UserRole.ADMIN || req.user?.role === UserRole.MANAGER;

    const result = await this.invoiceEditService.editInvoice(
      id,
      editDto,
      userId,
      isPrivileged,
    );
    if (userId) {
      await this.ordersCacheService.clearOrdersCache(userId);
    } else {
      await this.ordersCacheService.clearOrdersCache();
    }
    return result;
  }
  // get single order (guest can view their own guest order via orderId;
  // logged-in user can view only their own; admin/manager can view any)
  @Get(":id")
  @UseGuards(OptionalJwtAuthGuard)
  async findOne(
    @Param("id") id: string,
    @Req() req: OptionallyAuthenticatedRequest,
  ) {
    const userId = req.user?.id ?? null;
    const isPrivileged =
      req.user?.role === UserRole.ADMIN || req.user?.role === UserRole.MANAGER;
    return await this.ordersReadService.findOne(id, userId, isPrivileged);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("order_delete")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  async remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return await this.ordersDeleteService.deleteOrder(id, req.user.id);
  }
}
