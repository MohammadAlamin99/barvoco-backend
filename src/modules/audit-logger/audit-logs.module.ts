import { Module } from "@nestjs/common";
import { PrismaModule } from "src/prisma/prisma.module";
import { AuditLogsController } from "./audit-logs.controller";
import { AuditLoggerService } from "./audit-logger.service";

@Module({
  imports: [PrismaModule],
  controllers: [AuditLogsController],
  providers: [AuditLoggerService],
  exports: [AuditLoggerService],
})
export class AuditLogsModule {}
