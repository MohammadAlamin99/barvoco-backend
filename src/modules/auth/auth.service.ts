import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  InternalServerErrorException,
  Logger,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { UsersService } from "../users/users.service";
import { PrismaService } from "src/prisma/prisma.service";
import { LoginDto } from "./dto/login.dto";
import { CreateUserDto } from "../users/dto/create-user.dto";
import { StringValue } from "ms";
import * as bcrypt from "bcrypt";
import { AuthenticatedUser } from "src/@types/AuthenticatedUser.type";
import { UserStatus } from "@prisma/client";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  // registration
  async registartion(dto: CreateUserDto) {
    try {
      const existingUser = await this.prisma.user.findFirst({
        where: {
          OR: [{ phone: dto.phone }, dto.email ? { email: dto.email } : {}],
        },
      });

      if (existingUser) {
        this.logger.warn(
          `Registration rejected. Profile credentials already active: ${dto.phone}`,
        );
        throw new ConflictException(
          "An account with this phone number or email address already exists.",
        );
      }

      // 🚀 FIXED: Changed from argon2.hash to pure bcrypt hashing
      const hashedPassword = await bcrypt.hash(dto.password.trim(), 10);

      const userRecord = await this.prisma.user.create({
        data: {
          name: dto.name,
          phone: dto.phone,
          email: dto.email || "",
          password: hashedPassword,
          role: "CUSTOMER",
          success_score: 10000,
        },
      });

      const user: AuthenticatedUser = {
        id: userRecord.id,
        name: userRecord.name,
        email: userRecord.email ?? "",
        phone: userRecord.phone,
        role: userRecord.role,
        avatar: userRecord.avatar ?? null,
        status: userRecord.status,
      };

      const tokens = await this.generateTokens(user.id, user.role);
      await this.updateRefreshToken(user.id, tokens.refreshToken);

      return { user, ...tokens };
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown runtime error";
      this.logger.error(
        `Registration runtime exception trace: ${errorMessage}`,
      );
      throw new InternalServerErrorException(
        "Authentication engine processing failure.",
      );
    }
  }

  // login
  async login(dto: LoginDto) {
    const genericAuthErrorMessage = "Invalid phone number or password!";

    try {
      const baseUser = await this.usersService.findOneByPhone(dto.phone);
      if (!baseUser) {
        this.logger.warn(
          `Login failed: Phone signature not registered -> ${dto.phone}`,
        );
        throw new UnauthorizedException(genericAuthErrorMessage);
      }

      // 🚀 FIXED: Changed from argon2.verify to bcrypt.compare
      const isPasswordMatched = await bcrypt.compare(
        dto.password.trim(),
        baseUser.password,
      );

      if (!isPasswordMatched) {
        this.logger.warn(
          `Login failed: Password mismatch observed for phone target -> ${dto.phone}`,
        );
        throw new UnauthorizedException(genericAuthErrorMessage);
      }

      if (baseUser.status !== UserStatus.active) {
        this.logger.warn(`Login failed: Account is not active -> ${dto.phone}`);
        throw new UnauthorizedException(
          "Your account is not active. Please contact the administrator.",
        );
      }

      const user: AuthenticatedUser = {
        id: baseUser.id,
        name: baseUser.name,
        email: baseUser.email,
        phone: baseUser.phone,
        role: baseUser.role,
        avatar: baseUser.avatar ?? null,
        status: baseUser.status,
      };

      const tokens = await this.generateTokens(user.id, user.role);
      await this.updateRefreshToken(user.id, tokens.refreshToken);

      return {
        user,
        ...tokens,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown runtime error";
      this.logger.error(`Login transactional runtime fault: ${errorMessage}`);
      throw new InternalServerErrorException(
        "Authentication engine processing failure.",
      );
    }
  }

  private async generateTokens(userId: string, role: string) {
    const payload = { sub: userId, role };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: process.env.JWT_ACCESS_SECRET!,
        expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN || "15m") as StringValue,
      }),
      this.jwtService.signAsync(payload, {
        secret: process.env.JWT_REFRESH_SECRET!,
        expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || "7d") as StringValue,
      }),
    ]);
    return { accessToken, refreshToken };
  }

  private async updateRefreshToken(
    userId: string,
    refreshToken: string,
  ): Promise<void> {
    // 🚀 FIXED: Changed from argon2 to standard bcrypt hashing for persistent session tokens
    const hashedToken = await bcrypt.hash(refreshToken.trim(), 10);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        refresh_token: hashedToken,
        last_login: new Date(),
      },
    });
  }
}
