import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ServeStaticModule } from "@nestjs/serve-static";
import { join } from "path";

import { AppController } from "./app.controller";
import { AppService } from "./app.service";

import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { ConfigModule } from "@nestjs/config";
import { CacheModule } from "@nestjs/cache-manager";
import { redisStore } from "cache-manager-redis-yet";

import { TestModule } from "./modules/test/test.module";
import { UsersModule } from "./modules/users/users.module";
import { AuthModule } from "./modules/auth/auth.module";
import { CategoriesModule } from "./modules/caterory/category.module";
import { BrandsModule } from "./modules/brand/brands.module";
import { SuppliersModule } from "./modules/suppliers/suppliers.module";
import { TagsModule } from "./modules/tags/tags.module";
import { ProductsModule } from "./modules/products/products.module";
import { CouponsModule } from "./modules/coupons/coupons.module";
import { CartModule } from "./modules/cart/cart.module";
import { UnitsModule } from "./modules/unit/units.module";
import { ShippingSettingsModule } from "./modules/shipping-settings/shipping-settings.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { ReviewsModule } from "./modules/review/reviews.module";
import { IncompleteOrdersModule } from "./modules/incomplete-orders/incomplete-orders.module";
import { DashboardModule } from "./modules/dashborad/dashboard.module";
import { AnalyticsModule } from "./modules/analytics/analytics.module";
import { BusinessReportModule } from "./modules/business-report/business-report.module";
import { BlogsModule } from "./modules/blog/blogs.module";
import { WishlistModule } from "./modules/wishlist/wishlist.module";
import { ChatModule } from "./modules/chat/chat.module";
import { LandingPageModule } from "./modules/landing-page/landing-page.module";

import { VisitorMiddleware } from "./modules/analytics/visitor.middleware";
import { BannersModule } from "./modules/banner/banners.module";
import { FaqsModule } from "./modules/faq/faqs.module";
import { CampaignsModule } from "./modules/campaigns/campaigns.module";
import { SettingsModule } from "./modules/settings/settings.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { ChatSettingsModule } from "./modules/chat-settings/chat-settings.module";
import { TestimonialsModule } from "./modules/testimonial/testimonial.module";
import { NotificationModule } from "./modules/notification/notification.module";
import { SmsSettingsModule } from "./modules/sms-settings/sms-settings.module";
import { EmailSettingsModule } from "./modules/email-settings/email-settings.module";
import { PaymentSettingsModule } from "./modules/payment-settings/payment-settings.module";
import { SslCommerzModule } from "./modules/sslcommerz/sslcommerz.module";

import { RedisModule } from "./redis/redis.module";

// Professional logging import
import { LoggerModule } from "nestjs-pino";
import { MarketingIntegrationsModule } from "./modules/marketing-integrations/marketing-integrations.module";
import { CourierSettingsModule } from "./modules/courier-settings/courier-settings.module";
import { VisualSearchModule } from "./modules/visual-search/visual-search.module";
import { PopupBannerModule } from "./modules/popup-banner/popup-banner.module";
import { SearchPlaceholderModule } from "./modules/search/search-placeholder.module";
import { AuditLogsModule } from "./modules/audit-logger/audit-logs.module";
import { WooCommerceSyncModule } from "./modules/woocommerce-sync/woocommerce-sync.module";
import { ProductRequestModule } from "./modules/product-request/product-request.module";
import { PinoLogger } from "nestjs-pino";

@Module({
  imports: [
    // Added Professional Logging Configuration
    LoggerModule.forRoot({
      pinoHttp: {
        transport:
          process.env.NODE_ENV !== "production"
            ? { target: "pino-pretty", options: { colorize: true } }
            : undefined,
        redact: {
          paths: [
            "req.headers.authorization",
            "req.body.password",
            "req.body.token",
          ],
          censor: "***",
        },
        level: process.env.NODE_ENV !== "production" ? "debug" : "info",
      },
    }),

    ConfigModule.forRoot({
      isGlobal: true,
    }),

    // Serve uploaded images from public/uploads
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), "public", "uploads"),
      serveRoot: "/uploads",
    }),

    ThrottlerModule.forRoot({
      skipIf: (context) => {
        const req = context.switchToHttp().getRequest();
        const path = req.path || "";
        return (
          path === "/" ||
          path === "/favicon.ico" ||
          path.endsWith("/visitor-ping") ||
          path.startsWith("/uploads") ||
          path.startsWith("/wp-content") ||
          path.includes("webhook") ||
          path.includes("sslcommerz")
        );
      },
      throttlers: [
        {
          name: "short",
          ttl: 1000,
          limit: 30, // 30 req/sec burst limit
        },
        {
          name: "medium",
          ttl: 10000,
          limit: 120, // 120 req/10sec
        },
        {
          name: "long",
          ttl: 60000,
          limit: 400, // 400 req/min
        },
      ],
      errorMessage: "Too many requests. Please slow down.",
    }),

    CacheModule.registerAsync({
      isGlobal: true,
      inject: [PinoLogger],
      useFactory: async (pinoLogger: PinoLogger) => {
        const logger = pinoLogger.logger.child({ context: "Redis" });

        try {
          const store = await redisStore({
            url: process.env.REDIS_URL || "redis://localhost:6379",
            ttl: 5 * 60 * 1000,
          });

          logger.info("Redis connected and ready");

          return { store };
        } catch (error) {
          logger.error({ err: error }, "Redis initialization failed");
          throw error;
        }
      },
    }),

    RedisModule,
    PrismaModule,
    TestModule,
    UsersModule,
    AuthModule,
    CategoriesModule,
    BrandsModule,
    SuppliersModule,
    TagsModule,
    ProductsModule,
    OrdersModule,
    CouponsModule,
    CartModule,
    UnitsModule,
    ShippingSettingsModule,
    ReviewsModule,
    IncompleteOrdersModule,
    DashboardModule,
    AnalyticsModule,
    BusinessReportModule,
    BlogsModule,
    WishlistModule,
    ChatModule,
    LandingPageModule,
    BannersModule,
    FaqsModule,
    CampaignsModule,
    SettingsModule,
    InventoryModule,
    ChatSettingsModule,
    TestimonialsModule,
    NotificationModule,
    SmsSettingsModule,
    EmailSettingsModule,
    PaymentSettingsModule,
    SslCommerzModule,
    MarketingIntegrationsModule,
    CourierSettingsModule,
    VisualSearchModule,
    PopupBannerModule,
    SearchPlaceholderModule,
    AuditLogsModule,
    WooCommerceSyncModule,
    ProductRequestModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(VisitorMiddleware).forRoutes("*");
  }
}
