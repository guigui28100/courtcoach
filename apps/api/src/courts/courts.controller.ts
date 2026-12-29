import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { AuthUser } from "../common/auth.types";
import { CurrentUser, Roles } from "../common/decorators";
import { AccessDto, BookDto, CourtSettingsDto, PaidDto } from "./courts.dto";
import { CourtsService } from "./courts.service";

// Réservation des terrains : les adhérents autorisés par le coach réservent ; le coach et le président gèrent ; le bureau et les entraîneurs voient seulement
@Roles(Role.COACH, Role.PRESIDENT)
@Controller("courts")
export class CourtsController {
  constructor(private readonly svc: CourtsService) {}
  @Roles(Role.ADULT, Role.COACH, Role.PRESIDENT, Role.BUREAU, Role.TRAINER) @Get("plan") plan(@CurrentUser() u: AuthUser, @Query("date") date?: string) { return this.svc.plan(u, date); }
  @Roles(Role.ADULT) @Get("partners") partners(@CurrentUser() u: AuthUser) { return this.svc.partners(u); }
  @Roles(Role.ADULT) @Post("bookings") book(@CurrentUser() u: AuthUser, @Body() dto: BookDto) { return this.svc.book(u, dto); }
  @Roles(Role.ADULT, Role.COACH, Role.PRESIDENT) @Delete("bookings/:id") cancel(@CurrentUser() u: AuthUser, @Param("id") id: string) { return this.svc.cancel(u, id); }
  @Get("members") members(@CurrentUser() u: AuthUser) { return this.svc.members(u); }
  @Put("members/:id") @HttpCode(200) setAccess(@Param("id") id: string, @Body() dto: AccessDto) { return this.svc.setAccess(id, dto.access); }
  @Get("guests") guests() { return this.svc.guests(); }
  @Put("bookings/:id/paid") @HttpCode(200) paid(@Param("id") id: string, @Body() dto: PaidDto) { return this.svc.setPaid(id, dto.paid); }
  @Get("settings") settings() { return this.svc.settings(); }
  @Roles(Role.COACH) @Put("settings") @HttpCode(200) setSettings(@Body() dto: CourtSettingsDto) { return this.svc.setSettings(dto); }
}
