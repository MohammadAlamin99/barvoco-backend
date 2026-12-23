import {
  Controller,
  Get,
  Post,
  Body,
  Put,
  Patch,
  UseGuards,
  Req,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Param,
  Query,
  Delete,
} from "@nestjs/common";

import { FileInterceptor } from "@nestjs/platform-express";

import { UsersService } from "./users.service";

import { AuthGuard } from "@nestjs/passport";

import { Request } from "express";

import { ImageUploadInterceptor } from "src/common/interceptors/local-files.interceptor";

import { UpdateProfileDto, AddAddressDto } from "./dto/update-profile.dto";

import { CreateUserDto } from "./dto/create-user.dto";
import { BulkDeleteUserDto } from "./dto/bulk-delete-user.dto";
import { UserRole } from "@prisma/client";

import { AdminUpdateUserDto } from "./dto/admin-user-update-dto";

import { ChangePasswordDto } from "./dto/change-password.dto";

import { UpdatePermissionsDto } from "./dto/update-permissions.dto";

import { PrismaService } from "src/prisma/prisma.service";

import { PermissionsGuard } from "src/common/guards/permissions.guard";

import { CheckPermissions } from "src/common/decorators/permissions.decorator";

interface AuthenticatedRequest extends Request {
  user: { id: string; role: UserRole; permissions?: string[] };

  uploadedFileUrl?: string;
}

@Controller("users")
@UseGuards(AuthGuard("jwt"))
export class UsersController {
  constructor(
    private readonly usersService: UsersService,

    private readonly prisma: PrismaService,
  ) {}

  // --- 1. STATIC ROUTES (Must come before dynamic :id routes) ---

  // User's own profile (Accessible by everyone)

  @Get("profile")
  getProfile(@Req() req: AuthenticatedRequest) {
    return this.usersService.getProfile(req.user.id);
  }

  // Get customer directory (Admin/Manager)

  @Get("admin/all")
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Customer & Review")
  async findAll(@Query() query: any) {
    return this.usersService.findAllForAdmin(query);
  }

  // Get staff/admin list (Admin/Manager)

  @Get("admin/staff")
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Admin Control")
  async getAdminStaff(@Query() query: any) {
    return this.usersService.findAllAdmins(query);
  }

  // --- 2. ACTION ROUTES ---

  @Post()
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Admin Control")
  async create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.createUser(createUserDto);
  }

  @Patch(":id/permissions")
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Admin Control")
  async updatePermissions(
    @Param("id") id: string,
    @Body() dto: UpdatePermissionsDto,
  ) {
    return this.usersService.updatePermissions(id, dto.permissions);
  }

  @Put("admin-update/:id")
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Admin Control")
  async updateStatus(
    @Param("id") userId: string,
    @Body() dto: AdminUpdateUserDto,
  ) {
    return this.usersService.updateUserByAdmin(userId, dto);
  }

  @Put("profile")
  updateProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(req.user.id, dto);
  }

  @Patch("change-password")
  async changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    return await this.usersService.changePassword(req.user.id, dto);
  }

  @Post("addresses")
  addAddress(@Req() req: AuthenticatedRequest, @Body() dto: AddAddressDto) {
    return this.usersService.addNewAddress(req.user.id, dto);
  }

  @Post("logout")
  async logout(@Req() req: AuthenticatedRequest) {
    return await this.usersService.logout(req.user.id);
  }

  // --- 3. DYNAMIC & SENSITIVE ROUTES (Placed at the bottom to avoid clashing) ---

  // Bulk Delete Users (Admin & Staff with 'Customer & Review' / 'Admin Control' permissions)
  @Delete("bulk-delete")
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Customer & Review", "Admin Control")
  async bulkDelete(
    @Body() dto: BulkDeleteUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.usersService.bulkDeleteUsers(dto.ids, req.user);
  }

  // Delete User (Super Admin & Staff with 'Customer & Review' / 'Admin Control' permissions)
  @Delete(":id")
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Customer & Review", "Admin Control")
  async deleteUser(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.usersService.deleteUser(id, req.user);
  }

  // Find one user by ID (Staff area)

  // 🚀 CRITICAL: This MUST be below 'profile' or it catches 'profile' as an ID

  @Get(":id")
  @UseGuards(PermissionsGuard)
  @CheckPermissions("Admin Control")
  async findOne(@Param("id") id: string) {
    return this.usersService.findOneById(id);
  }

  @Patch("avatar")
  @UseInterceptors(
    FileInterceptor("image"),

    ImageUploadInterceptor({
      folder: "avatars",

      prefix: "avatar",

      width: 300,

      height: 300,
    }),
  )
  async uploadAvatar(
    @UploadedFile() file: Express.Multer.File,

    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) throw new BadRequestException("Please upload an image file!");

    const relativePath = req.uploadedFileUrl;

    if (!relativePath) throw new BadRequestException("Avatar upload failed!");

    return await this.usersService.updateAvatarPath(req.user.id, relativePath);
  }
}
