import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from "@nestjs/common";
import { CreateTestimonialDto } from "./dto/create-testimonial.dto";
import { TestimonialType, UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { Roles } from "src/common/decorators/roles.decorator";
import { TestimonialsService } from "./testimonial.service";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("testimonials")
export class TestimonialsController {
  constructor(private readonly testimonialsService: TestimonialsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  create(@Body() dto: CreateTestimonialDto) {
    return this.testimonialsService.create(dto);
  }

  @Get()
  findAll(@Query("type") type?: TestimonialType) {
    return this.testimonialsService.findAll(type, false);
  }

  @Get("admin-list")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  findAllAdmin(@Query("type") type?: TestimonialType) {
    return this.testimonialsService.findAll(type, true);
  }

  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(@Param("id") id: string, @Body() dto: Partial<CreateTestimonialDto>) {
    return this.testimonialsService.update(id, dto);
  }

  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("content_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  remove(@Param("id") id: string) {
    return this.testimonialsService.remove(id);
  }
}
