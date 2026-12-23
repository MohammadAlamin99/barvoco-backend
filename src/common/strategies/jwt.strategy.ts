import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { UsersService } from "src/modules/users/users.service";
import { Request } from "express";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor(private readonly usersService: UsersService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        // 1. Check for explicit incoming Authorization Bearer header first
        ExtractJwt.fromAuthHeaderAsBearerToken(),

        // 2. Look for the admin_token cookie safely
        (request: Request) => {
          if (request.headers["x-customer-request"] === "true") {
            return null;
          }

          let token: string | null = null;
          if (request && request.cookies) {
            token = request.cookies["admin_token"];
          }
          if (!token && request.headers.cookie) {
            const match = request.headers.cookie.match(/admin_token=([^;]+)/);
            if (match) token = match[1];
          }
          return token;
        },

        // 3. Fallback to the standard customer auth_token cookie last
        (request: Request) => {
          if (request.headers["x-admin-request"] === "true") {
            return null;
          }

          let token: string | null = null;
          if (request && request.cookies) {
            token = request.cookies["auth_token"];
          }
          if (!token && request.headers.cookie) {
            const match = request.headers.cookie.match(/auth_token=([^;]+)/);
            if (match) token = match[1];
          }
          return token;
        },
      ]),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET as string,
    });
  }

  async validate(payload: { sub: string; role: string }) {
    // database theke user data niye asha
    const user = await this.usersService.findOneById(payload.sub);

    if (!user) {
      throw new UnauthorizedException("User not found or token invalid");
    }

    // if user is blocked then stop him
    if (user.status !== "active") {
      throw new UnauthorizedException("Your account is currently suspended.");
    }

    // return user data
    return {
      id: user.id,
      role: user.role,
      permissions: user.permissions,
    };
  }
}
