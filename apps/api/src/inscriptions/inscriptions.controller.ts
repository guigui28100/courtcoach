import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Role } from "@prisma/client";
import { Public, Roles } from "../common/decorators";
import { DataDto, StatusDto } from "./inscriptions.dto";
import { InscriptionsService } from "./inscriptions.service";

// Formulaire d'inscription des adhérents : public pour s'inscrire, COACH SEUL pour lire (noms, dates de naissance, contacts, dont des mineurs)
@Controller("inscriptions")
export class InscriptionsController {
  constructor(private readonly svc: InscriptionsService) {}
  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get("config") config() { return this.svc.publicConfig(); }
  @Public() @Throttle({ default: { limit: 6, ttl: 60_000 } }) @Post() submit(@Body() dto: DataDto) { return this.svc.submit(dto.data); }
  @Roles(Role.COACH) @Get("admin") admin() { return this.svc.admin(); }
  @Roles(Role.COACH) @Put("admin/config") @HttpCode(200) setConfig(@Body() dto: DataDto) { return this.svc.setConfig(dto.data); }
  @Roles(Role.COACH) @Put("admin/:id/data") @HttpCode(200) correct(@Param("id") id: string, @Body() dto: DataDto) { return this.svc.correct(id, dto.data); }
  @Roles(Role.COACH) @Patch("admin/:id") update(@Param("id") id: string, @Body() dto: StatusDto) { return this.svc.update(id, dto); }
  @Roles(Role.COACH) @Delete("admin/:id") remove(@Param("id") id: string) { return this.svc.remove(id); }
}
