process.on("unhandledRejection", (reason) => {
  console.warn("⚠️ [Unhandled Rejection]", reason);
});
process.on("uncaughtException", (error) => {
  console.error("💥 [Uncaught Exception]", error);
});

import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import helmet from "helmet";
import { ValidationPipe } from "@nestjs/common";
import { ResponseInterceptor } from "./common/interceptors/response.interceptor";
import { GlobalExceptionFilter } from "./common/filters/global-exception.filter";
import { NestExpressApplication } from "@nestjs/platform-express";
// import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from "cookie-parser";
import { json, urlencoded } from "express";
import * as path from "path";
import * as fs from "fs";

// Professional logging import
import { Logger } from "nestjs-pino";

async function bootstrap() {
  // Added bufferLogs to ensure logs aren't lost during startup
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  app.set("trust proxy", 1);

  // Use pino logger for all internal NestJS events
  app.useLogger(app.get(Logger));

  app.use(cookieParser());

  // app.use(json({ limit: "50mb" }));
  // app.use(urlencoded({ extended: true, limit: "50mb" }));

  app.use((req, res, next) => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    if (req.headers["content-type"]?.includes("multipart/form-data")) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call
      return next();
    }
    json({ limit: "50mb" })(req, res, next);
  });

  app.use((req, res, next) => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    if (req.headers["content-type"]?.includes("multipart/form-data")) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call
      return next();
    }
    urlencoded({ extended: true, limit: "50mb" })(req, res, next);
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: "cross-origin",
      },
    }),
  );

  // Legacy media fallback for WooCommerce / wp-content/uploads URLs
  const legacyCache = new Map<string, string>();
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  const searchDirs = [
    "products",
    "categories",
    "variants",
    "real-images",
    "banners",
    "blogs",
    "",
  ];

  app.use("/wp-content/uploads", (req, res, next) => {
    const requestedFile = path.basename(req.path);
    if (!requestedFile || requestedFile === "/" || requestedFile === ".") {
      return next();
    }

    // 1. In-memory cache hit
    if (legacyCache.has(requestedFile)) {
      const cached = legacyCache.get(requestedFile)!;
      if (fs.existsSync(cached)) {
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
        return res.sendFile(cached);
      } else {
        legacyCache.delete(requestedFile);
      }
    }

    // 2. Search on disk in uploads folders
    let matchedFile: string | null = null;
    for (const sub of searchDirs) {
      const dir = path.join(uploadsDir, sub);
      if (!fs.existsSync(dir)) continue;

      const directPath = path.join(dir, requestedFile);
      if (fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
        matchedFile = directPath;
        break;
      }

      try {
        const files = fs.readdirSync(dir);
        const found = files.find(
          (f) => f.endsWith(requestedFile) || f.includes(requestedFile),
        );
        if (found) {
          matchedFile = path.join(dir, found);
          break;
        }
      } catch {}
    }

    if (matchedFile) {
      legacyCache.set(requestedFile, matchedFile);
      res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
      return res.sendFile(matchedFile);
    }

    return res
      .status(404)
      .json({ error: "Legacy media not found", requested: requestedFile });
  });

  // Smart fallback for /uploads/products (resolves prefixed files like p-xxx-0-filename.webp)
  app.use("/uploads/products", (req, res, next) => {
    const requestedFile = path.basename(req.path);
    if (!requestedFile || requestedFile === "/" || requestedFile === ".") {
      return next();
    }

    const productsDir = path.join(uploadsDir, "products");
    if (!fs.existsSync(productsDir)) return next();

    // If exact file exists, pass through to static server
    const exactPath = path.join(productsDir, requestedFile);
    if (fs.existsSync(exactPath) && fs.statSync(exactPath).isFile()) {
      return next();
    }

    // Fuzzy search for partial/prefixed filename
    try {
      const files = fs.readdirSync(productsDir);
      const found = files.find(
        (f) => f.endsWith(requestedFile) || f.includes(requestedFile),
      );
      if (found) {
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
        return res.sendFile(path.join(productsDir, found));
      }
    } catch {}

    next();
  });

  app.enableCors({
    // origin: ["http://localhost:3000"],
    origin: process.env.FRONTEND_URL
      ? process.env.FRONTEND_URL.split(",")
      : true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Cookie",
      "X-Admin-Request",
      "X-Customer-Request",
    ],
  });

  // Global prefix
  app.setGlobalPrefix("api/v1", {
    exclude: ["/", "favicon.ico"],
  });

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: false,
    }),
  );

  // Global interceptor
  app.useGlobalInterceptors(new ResponseInterceptor());

  // Global exception filter
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Swagger configuration
  // const config = new DocumentBuilder()
  //   .setTitle('Barvoco API')
  //   .setDescription('Backend API documentation')
  //   .setVersion('1.0')
  //   .addBearerAuth()
  //   .build();

  // const document = SwaggerModule.createDocument(app, config);

  // Save OpenAPI JSON file
  // writeFileSync('./swagger.json', JSON.stringify(document, null, 2));

  // Swagger UI
  // SwaggerModule.setup('api/docs', app, document);

  // OpenAPI JSON endpoint
  // app.getHttpAdapter().get('/api/docs-json', (_req, res) => {
  //   res.type('application/json');
  //   res.send(document);
  // });

  // Shutdown hooks
  app.enableShutdownHooks();

  const PORT = process.env.PORT || 3000;

  await app.listen(PORT, "0.0.0.0");
  // console.log(`📘 Swagger UI: http://localhost:${PORT}/api/docs`);
  // console.log(`📄 Swagger JSON: http://localhost:${PORT}/api/docs-json`);
  // console.log(`💾 swagger.json generated in project root`);
}

bootstrap().catch((err) => console.error(err));
