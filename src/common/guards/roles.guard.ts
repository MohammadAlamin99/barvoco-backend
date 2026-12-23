import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { UserRole } from "@prisma/client";
import { Request } from "express";
import { ROLES_KEY } from "../decorators/roles.decorator";
import { PERMISSIONS_KEY } from "../decorators/permissions.decorator";

interface AuthenticatedUser {
  role: UserRole;
  permissions?: string[];
}

interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user;

    if (!user) throw new ForbiddenException("User not authenticated");

    // 1. ADMIN BYPASS
    if (user.role === UserRole.ADMIN) return true;

    // 2. PUBLIC/AUTH-ONLY ROUTE: If no roles or permissions are required,
    // allow anyone who is logged in (including Customers and Managers).
    if (!requiredRoles && !requiredPermissions) {
      return true;
    }

    // 3. CHECK PERMISSIONS (For Managers)
    if (user.role === UserRole.MANAGER && requiredPermissions) {
      const userPermissions = user.permissions ?? [];
      const hasPermission = requiredPermissions.some((perm) =>
        userPermissions.includes(perm),
      );
      if (hasPermission) return true;
    }

    // 4. CHECK ROLES
    if (requiredRoles && requiredRoles.includes(user.role)) {
      return true;
    }

    // 5. FINAL BLOCK
    throw new ForbiddenException(
      "You do not have permission to access this resource!",
    );
  }
}
