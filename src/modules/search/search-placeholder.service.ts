import { Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateSearchPlaceholderDto } from "./dto/create-search-placeholder.dto";
import { UpdateSearchPlaceholderDto } from "./dto/update-search-placeholder.dto";

@Injectable()
export class SearchPlaceholderService {
  constructor(private prisma: PrismaService) {}

  create(dto: CreateSearchPlaceholderDto) {
    return this.prisma.searchPlaceholder.create({ data: dto });
  }

  findAll() {
    return this.prisma.searchPlaceholder.findMany({
      orderBy: { order: "asc" },
    });
  }

  getActive() {
    return this.prisma.searchPlaceholder.findMany({
      where: { isActive: true },
      orderBy: { order: "asc" },
    });
  }

  findOne(id: number) {
    return this.prisma.searchPlaceholder.findUnique({ where: { id } });
  }

  update(id: number, dto: UpdateSearchPlaceholderDto) {
    return this.prisma.searchPlaceholder.update({ where: { id }, data: dto });
  }

  remove(id: number) {
    return this.prisma.searchPlaceholder.delete({ where: { id } });
  }
}
