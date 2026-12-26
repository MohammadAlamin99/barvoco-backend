import { Logger, Module } from "@nestjs/common";
import { CacheModule } from "@nestjs/cache-manager";
import { createResilientRedisCacheOptions } from "src/redis/redis.module";
import { BrandsService } from "./brands.service";
import { BrandsController } from "./brands.controller";
import { PrismaModule } from "src/prisma/prisma.module";

@Module({
  imports: [
    PrismaModule,
    CacheModule.registerAsync({
      useFactory: async () => {
        const logger = new Logger("BrandsCache");
        return createResilientRedisCacheOptions(300000, (msg) =>
          logger.warn(msg),
        );
      },
    }),
  ],
  controllers: [BrandsController],
  providers: [BrandsService],
  exports: [BrandsService],
})
export class BrandsModule {}
