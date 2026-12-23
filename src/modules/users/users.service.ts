import {
  Injectable,
  NotFoundException,
  InternalServerErrorException,
  Logger,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { UpdateProfileDto, AddAddressDto } from "./dto/update-profile.dto";
import { CreateUserDto } from "./dto/create-user.dto";
import * as bcrypt from "bcrypt";
import { Prisma, UserRole, UserStatus } from "@prisma/client";
import { AdminUpdateUserDto } from "./dto/admin-user-update-dto";
import { ChangePasswordDto } from "./dto/change-password.dto";

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  constructor(private readonly prisma: PrismaService) {}

  async findOneByPhone(phone: string) {
    return this.prisma.user.findUnique({
      where: { phone },
    });
  }

  async findAllForAdmin(query: {
    page?: number;
    limit?: number;
    search?: string;
    sortOrder?: string; // 🚀 Added sortOrder
  }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;
    const search = query.search?.trim() ?? "";

    // 🚀 Handle sort direction
    const sort = query.sortOrder?.toLowerCase() === "asc" ? "asc" : "desc";

    const where: Prisma.UserWhereInput = {
      role: "CUSTOMER",
    };

    if (search) {
      where.AND = [
        { role: "CUSTOMER" },
        {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { phone: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        },
      ];
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          avatar: true,
          status: true,
          created_at: true,
          success_score: true,
        },
        orderBy: { created_at: sort }, // 🚀 Use dynamic sort
      }),
    ]);

    return {
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
      data,
    };
  }

  // create user
  async createUser(dto: CreateUserDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
    });

    if (existingUser) {
      throw new ConflictException("This phone number is already registered!");
    }

    const hashedPassword = await bcrypt.hash(dto.password.trim(), 10);

    return this.prisma.user.create({
      data: {
        name: dto.name,
        phone: dto.phone,
        email: dto.email || "",
        password: hashedPassword,
        role: dto.role || UserRole.CUSTOMER,
        permissions: dto.permissions || [],
        success_score: 10000,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        success_score: true,
        permissions: true,
        created_at: true,
      },
    });
  }

  async updatePermissions(userId: string, permissions: string[]) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: { permissions },
      select: {
        id: true,
        name: true,
        phone: true,
        role: true,
        permissions: true,
        updated_at: true,
      },
    });
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { addresses: { orderBy: { created_at: "asc" } } },
    });
    if (!user) throw new NotFoundException("User profile not found.");

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password, refresh_token, ...safeProfile } = user;
    return safeProfile;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    try {
      if (dto.email) {
        const existingEmailOwner = await this.prisma.user.findFirst({
          where: {
            email: dto.email,
            NOT: { id: userId },
          },
        });

        if (existingEmailOwner) {
          throw new ConflictException(
            "This email address is already linked to another account.",
          );
        }
      }

      return await this.prisma.$transaction(async (tx) => {
        const updatedUser = await tx.user.update({
          where: { id: userId },
          data: { name: dto.name, email: dto.email || undefined },
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            avatar: true,
          },
        });

        if (dto.primaryAddress) {
          const primary = await tx.address.findFirst({
            where: { userId, label: "PRIMARY" },
          });

          if (primary) {
            await tx.address.update({
              where: { id: primary.id },
              data: { address: dto.primaryAddress },
            });
          } else {
            await tx.address.create({
              data: { userId, address: dto.primaryAddress, label: "PRIMARY" },
            });
          }
        }

        return updatedUser;
      });
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const msg = error instanceof Error ? error.message : "Unknown error";
      this.logger.error(`PROFILE UPDATE FAULT: ${msg}`);
      throw new InternalServerErrorException(
        "Failed to process profile changes.",
      );
    }
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        throw new NotFoundException("User not found!");
      }

      const isPasswordMatched = await bcrypt.compare(
        dto.currentPassword.trim(),
        user.password,
      );

      if (!isPasswordMatched) {
        throw new BadRequestException("Current password is not correct!");
      }

      const hashedNewPassword = await bcrypt.hash(dto.newPassword.trim(), 10);

      await this.prisma.user.update({
        where: { id: userId },
        data: { password: hashedNewPassword },
      });

      return { success: true, message: "Password changed successfully!" };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      )
        throw error;
      const msg = error instanceof Error ? error.message : "Unknown error";
      this.logger.error(`CHANGE PASSWORD FAULT: ${msg}`);
      throw new InternalServerErrorException("Password change failed!");
    }
  }

  async addNewAddress(userId: string, dto: AddAddressDto) {
    return this.prisma.address.create({
      data: { userId, address: dto.address, label: "CUSTOM" },
    });
  }

  async updateAvatarPath(userId: string, imagePath: string) {
    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: { avatar: imagePath },
    });
    return {
      message: "Profile image uploaded successfully.",
      avatar: updatedUser.avatar,
    };
  }

  async logout(userId: string) {
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { refresh_token: null },
      });
      return { success: true, message: "Logged out successfully!" };
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown error";
      this.logger.error(`Logout fault: ${msg}`);
      throw new InternalServerErrorException("Failed to logout.");
    }
  }

  async findOneById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        permissions: true,
        avatar: true,
        last_login: true,
      },
    });
    if (!user) throw new NotFoundException("User not found");
    return user;
  }

  // find all users
  async findAllAdmins(query: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
  }) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 10;
    const skip = (page - 1) * limit;
    const search = query.search?.trim() ?? "";

    const where: Prisma.UserWhereInput = {
      role: { in: [UserRole.ADMIN, UserRole.MANAGER] },
      ...(query.status && { status: query.status as UserStatus }),
    };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: "desc" },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          avatar: true,
          created_at: true,
          last_login: true,
          success_score: true,
        },
      }),
    ]);

    return {
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      data,
    };
  }

  async updateUserByAdmin(userId: string, dto: AdminUpdateUserDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found!");

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        name: dto.name ?? user.name,
        email: dto.email ?? user.email,
        phone: dto.phone ?? user.phone,
        role: dto.role ?? user.role,
        status: dto.status ?? user.status,
        permissions: dto.permissions ?? user.permissions,
        avatar: dto.avatar ?? user.avatar,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        permissions: true,
        avatar: true,
        last_login: true, // Ensure it returns in update too
      },
    });

    return {
      success: true,
      message: "User updated successfully!",
      user: updatedUser,
    };
  }

  async deleteUser(
    userId: string,
    requestingUser?: { id: string; role: UserRole; permissions?: string[] },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException("User not found!");
    }

    // 1. Prevent user from deleting self
    if (requestingUser && requestingUser.id === userId) {
      throw new BadRequestException("You cannot delete your own account!");
    }

    // 2. If requester is MANAGER, they can only delete CUSTOMER accounts
    if (
      requestingUser &&
      requestingUser.role === UserRole.MANAGER &&
      user.role !== UserRole.CUSTOMER
    ) {
      throw new ForbiddenException(
        "Managers can only delete customer accounts!",
      );
    }

    // 3. Clean up Cart / CartItem if any exists
    const cart = await this.prisma.cart.findUnique({
      where: { user_id: userId },
    });
    if (cart) {
      await this.prisma.cartItem.deleteMany({
        where: { cartId: cart.id },
      });
      await this.prisma.cart.delete({
        where: { id: cart.id },
      });
    }

    // 4. Delete the user
    await this.prisma.user.delete({
      where: { id: userId },
    });

    return {
      success: true,
      message: `User '${user.name}' deleted successfully!`,
    };
  }

  async bulkDeleteUsers(
    ids: string[],
    requestingUser?: { id: string; role: UserRole; permissions?: string[] },
  ) {
    if (!ids || ids.length === 0) {
      throw new BadRequestException("No user IDs provided for deletion.");
    }

    // Prevent deleting self in bulk
    const filteredIds = requestingUser
      ? ids.filter((id) => id !== requestingUser.id)
      : ids;

    if (filteredIds.length === 0) {
      throw new BadRequestException("You cannot delete your own account.");
    }

    // Find users to delete
    const users = await this.prisma.user.findMany({
      where: { id: { in: filteredIds } },
      select: { id: true, role: true },
    });

    if (users.length === 0) {
      throw new NotFoundException("No matching users found to delete.");
    }

    // If requester is MANAGER, verify none of them are ADMIN or MANAGER
    if (requestingUser && requestingUser.role === UserRole.MANAGER) {
      const hasNonCustomer = users.some((u) => u.role !== UserRole.CUSTOMER);
      if (hasNonCustomer) {
        throw new ForbiddenException(
          "Managers can only delete customer accounts!",
        );
      }
    }

    const targetIds = users.map((u) => u.id);

    // Clean up Carts
    const carts = await this.prisma.cart.findMany({
      where: { user_id: { in: targetIds } },
      select: { id: true },
    });
    if (carts.length > 0) {
      const cartIds = carts.map((c) => c.id);
      await this.prisma.cartItem.deleteMany({
        where: { cartId: { in: cartIds } },
      });
      await this.prisma.cart.deleteMany({
        where: { id: { in: cartIds } },
      });
    }

    // Delete in transaction
    const deleteOperations = targetIds.map((id) =>
      this.prisma.user.delete({ where: { id } }),
    );
    await this.prisma.$transaction(deleteOperations);

    return {
      success: true,
      message: `${targetIds.length} user(s) deleted successfully!`,
      deletedCount: targetIds.length,
    };
  }
}
