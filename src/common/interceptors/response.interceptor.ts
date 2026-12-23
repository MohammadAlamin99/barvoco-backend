// import {
//   Injectable,
//   NestInterceptor,
//   ExecutionContext,
//   CallHandler,
// } from "@nestjs/common";
// import { map } from "rxjs/operators";

// @Injectable()
// export class ResponseInterceptor implements NestInterceptor {
//   intercept(context: ExecutionContext, next: CallHandler) {
//     return next.handle().pipe(
//       map((data) => ({
//         success: true,
//         // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
//         statusCode: context.switchToHttp().getResponse().statusCode,
//         message: "Request successful",
//         // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
//         data,
//         timestamp: new Date().toISOString(),
//       })),
//     );
//   }
// }

import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from "@nestjs/common";
import { map } from "rxjs/operators";

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const res = context.switchToHttp().getResponse();
    return next.handle().pipe(
      map((data) => {
        const contentType = res.getHeader("content-type");
        if (
          typeof data === "string" ||
          (contentType &&
            (contentType.includes("xml") || contentType.includes("csv")))
        ) {
          return data;
        }
        return {
          success: true,
          statusCode: res.statusCode,
          message: "Request successful",
          data,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
