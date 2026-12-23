import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Request, Response } from "express";

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("GlobalExceptionFilter");

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = "Internal server error";

    // 1. HTTP EXCEPTION (NestJS)
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === "string") {
        message = res;
      } else if (typeof res === "object" && res !== null) {
        const obj = res as Record<string, unknown>;
        message =
          typeof obj.message === "string"
            ? obj.message
            : Array.isArray(obj.message)
              ? String(obj.message[0])
              : typeof obj.error === "string"
                ? obj.error
                : message;
      }
    } else if (
      typeof exception === "object" &&
      exception !== null &&
      ((exception as Record<string, unknown>).isAxiosError === true ||
        (exception as Record<string, unknown>).name === "AxiosError")
    ) {
      // 2. THIRD-PARTY API ERRORS (Axios: Pathao, Steadfast, etc.)
      const axiosErr = exception as Record<string, unknown>;
      const resp = axiosErr.response as Record<string, unknown> | undefined;
      status =
        typeof resp?.status === "number" ? resp.status : HttpStatus.BAD_GATEWAY;

      const data = resp?.data;
      let apiMessage: string | null = null;
      if (typeof data === "object" && data !== null) {
        const d = data as Record<string, unknown>;
        apiMessage =
          typeof d.message === "string"
            ? d.message
            : typeof d.error_description === "string"
              ? d.error_description
              : typeof d.error === "string"
                ? d.error
                : null;
      } else if (typeof data === "string" && data.trim()) {
        apiMessage = data;
      }

      message =
        apiMessage ||
        (exception instanceof Error
          ? exception.message
          : "External courier/API request failed");
    } else if (
      typeof exception === "object" &&
      exception !== null &&
      typeof (exception as Record<string, unknown>).code === "string" &&
      ((exception as Record<string, unknown>).code as string).startsWith("P")
    ) {
      // 3. PRISMA ERROR HANDLING
      const code = (exception as Record<string, unknown>).code as string;
      const meta = (exception as Record<string, unknown>).meta as
        | Record<string, unknown>
        | undefined;
      const metaDetails = meta ? JSON.stringify(meta) : "";

      switch (code) {
        case "P2002":
          status = HttpStatus.CONFLICT;
          message = `Duplicate field value violates unique constraint (${(meta?.target as string) || "field"})`;
          break;

        case "P2003":
          status = HttpStatus.BAD_REQUEST;
          message = `Foreign key constraint failed on (${(meta?.field_name as string) || (meta?.target as string) || metaDetails || "relation"})`;
          break;

        case "P2025":
          status = HttpStatus.NOT_FOUND;
          message = (meta?.cause as string) || "Record not found";
          break;

        case "P2000":
          status = HttpStatus.BAD_REQUEST;
          message = `Value too long for column: ${(meta?.column_name as string) || ""}`;
          break;

        case "P2006":
          status = HttpStatus.BAD_REQUEST;
          message = `Invalid value for field: ${(meta?.field_name as string) || ""}`;
          break;

        default: {
          status = HttpStatus.BAD_REQUEST;
          const cause = typeof meta?.cause === "string" ? meta.cause : null;
          const rawMsg =
            exception instanceof Error
              ? exception.message.split("\n").filter(Boolean).pop()
              : null;
          message = cause || rawMsg || `Database error (${code})`;
        }
      }
    } else if (
      typeof exception === "object" &&
      exception !== null &&
      typeof (exception as Record<string, unknown>).code === "string" &&
      /^[0-9A-Z]{5}$/.test(
        (exception as Record<string, unknown>).code as string,
      )
    ) {
      // 4. POSTGRES ERROR (pg library: 5-character SQLSTATE)
      const err = exception as Record<string, unknown>;
      const code = err.code as string;
      const detail = typeof err.detail === "string" ? err.detail : "";
      const table =
        typeof err.table === "string" ? ` on table "${err.table}"` : "";

      switch (code) {
        case "23505":
          status = HttpStatus.CONFLICT;
          message = `Duplicate key violates unique constraint${detail ? `: ${detail}` : ""}`;
          break;

        case "23503":
          status = HttpStatus.BAD_REQUEST;
          message = `Foreign key constraint failed${table}${detail ? `: ${detail}` : ""}`;
          break;

        case "23502":
          status = HttpStatus.BAD_REQUEST;
          message = `Not-null constraint failed on column "${String(err.column || "")}"${table}`;
          break;

        case "42703":
          status = HttpStatus.INTERNAL_SERVER_ERROR;
          message = `Undefined column in database${table}: ${String(err.message || "")}`;
          break;

        case "22P02":
          status = HttpStatus.BAD_REQUEST;
          message = `Invalid input syntax${detail ? `: ${detail}` : ""}`;
          break;

        default:
          status = HttpStatus.INTERNAL_SERVER_ERROR;
          message =
            detail ||
            (exception instanceof Error
              ? exception.message
              : `Database error occurred (${code})`);
      }
    } else if (exception instanceof Error) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = exception.message || "Internal server error";
    }

    // LOG ERROR
    this.logger.error(
      `${request.method} ${request.url} | ${message}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    //RESPONSE FORMAT
    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      errorDetails: exception instanceof Error ? exception.message : undefined,
      path: request.url,
      method: request.method,
      timestamp: new Date().toISOString(),
    });
  }
}
