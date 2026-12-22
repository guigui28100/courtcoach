import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Role } from "@prisma/client";
import { Public, Roles } from "../common/decorators";
import { CreateFormDto, DataDto, ResponseDto } from "./forms.dto";
import { FormsService } from "./forms.service";

// Formulaires libres (stages, animations…) : public pour répondre, COACH SEUL pour créer, régler et lire les réponses (noms, naissances, contacts, dont des mineurs)
@Controller("forms")
export class FormsController {
  constructor(private readonly svc: FormsService) {}
  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get("public/:slug") publicForm(@Param("slug") slug: string) { return this.svc.publicForm(slug); }
  @Public() @Throttle({ default: { limit: 6, ttl: 60_000 } }) @Post("public/:slug") submit(@Param("slug") slug: string, @Body() dto: DataDto) { return this.svc.submit(slug, dto.data); }
  @Roles(Role.COACH) @Get() list() { return this.svc.list(); }
  @Roles(Role.COACH) @Post() create(@Body() dto: CreateFormDto) { return this.svc.create(dto.title, dto.template); }
  @Roles(Role.COACH) @Get("admin/:id") admin(@Param("id") id: string) { return this.svc.admin(id); }
  @Roles(Role.COACH) @Put("admin/:id") @HttpCode(200) setConfig(@Param("id") id: string, @Body() dto: DataDto) { return this.svc.setConfig(id, dto.data); }
  @Roles(Role.COACH) @Delete("admin/:id") remove(@Param("id") id: string) { return this.svc.remove(id); }
  @Roles(Role.COACH) @Patch("admin/:id/responses/:rid") updateResponse(@Param("id") id: string, @Param("rid") rid: string, @Body() dto: ResponseDto) { return this.svc.updateResponse(id, rid, dto); }
  @Roles(Role.COACH) @Delete("admin/:id/responses/:rid") removeResponse(@Param("id") id: string, @Param("rid") rid: string) { return this.svc.removeResponse(id, rid); }
}
