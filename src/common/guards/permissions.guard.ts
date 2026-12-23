import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { UserRole } from "@prisma/client";
import { Request } from "express";
import { PERMISSIONS_KEY } from "../decorators/permissions.decorator";

// 1. Define an interface for the user object attached to the request
interface AuthenticatedUser {
  role: UserRole;
  permissions?: string[];
}

// 2. Extend the Express Request to include our User type
interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Fix: Explicitly type the request object
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user;

    // 1. If no user, block immediately
    if (!user) {
      throw new ForbiddenException("User not authenticated");
    }

    // 2. If user is ADMIN, allow everything
    // Now TypeScript knows 'user.role' is of type 'UserRole'
    if (user.role === UserRole.ADMIN) {
      return true;
    }

    // 3. THE ROLE WALL: If user is CUSTOMER, block immediately
    if (user.role === UserRole.CUSTOMER) {
      throw new ForbiddenException("Access denied: Staff only area");
    }

    // 4. If user is MANAGER
    if (user.role === UserRole.MANAGER) {
      if (!requiredPermissions || requiredPermissions.length === 0) {
        return true;
      }

      // Now TypeScript knows 'user.permissions' is 'string[] | undefined'
      const userPermissions: string[] = user.permissions ?? [];
      const hasPermission = requiredPermissions.some((perm) =>
        userPermissions.includes(perm),
      );

      if (hasPermission) {
        return true;
      }

      throw new ForbiddenException("You do not have the required permission");
    }

    // Block any other roles by default
    return false;
  }
}
