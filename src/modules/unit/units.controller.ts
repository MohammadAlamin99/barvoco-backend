import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Patch,
  Delete,
  UseGuards,
  Query,
} from "@nestjs/common";
import { UnitsService } from "./units.service";
import { CreateUnitDto } from "./dto/create-unit.dto";
import { UpdateUnitDto } from "./dto/update-unit.dto";
import { UnitQueryDto } from "./dto/unit-query.dto";
import { Roles } from "src/common/decorators/roles.decorator";
import { UserRole } from "@prisma/client";
import { AuthGuard } from "@nestjs/passport";
import { RolesGuard } from "src/common/guards/roles.guard";
import { CheckPermissions } from "src/common/decorators/permissions.decorator";

@Controller("units")
export class UnitsController {
  constructor(private readonly unitsService: UnitsService) {}

  /**
   *  Create Unit (Admin Only)
   */
  @Post()
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  create(@Body() dto: CreateUnitDto) {
    return this.unitsService.create(dto);
  }

  /**
   *  Get All Units (Public)
   */
  @Get()
  findAll(@Query() query: UnitQueryDto) {
    return this.unitsService.findAll(query);
  }

  /**
   *  Get Single Unit (Public)
   */
  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.unitsService.findOne(id);
  }

  /**
   *  Update Unit (Admin Only)
   */
  @Patch(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  update(@Param("id") id: string, @Body() dto: UpdateUnitDto) {
    return this.unitsService.update(id, dto);
  }

  /**
   *  Delete Unit (Admin Only)
   */
  @Delete(":id")
  @Roles(UserRole.ADMIN)
  @CheckPermissions("category_view")
  @UseGuards(AuthGuard("jwt"), RolesGuard)
  remove(@Param("id") id: string) {
    return this.unitsService.remove(id);
  }
}
