import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { Role } from "@prisma/client";
import { AuthUser } from "../common/auth.types";
import { CurrentUser, Roles } from "../common/decorators";
import { ClubEventDto, PeopleDto, ScheduleDto, ReorderDto, StageDto, TeamCountsDto, TournoiDto } from "./club.dto";
import { ClubService } from "./club.service";

// Planning du club : le coach et le président le gèrent ; les membres du bureau le VOIENT et peuvent PROPOSER des événements, toujours « prévisionnels » (seul le coach valide) ; aucun accès pour les entraîneurs, les adultes ni les familles
@Roles(Role.COACH, Role.PRESIDENT)
@Controller("club")
export class ClubController {
  constructor(private readonly svc: ClubService) {}
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU, Role.TRAINER) @Get("plan") plan() { return this.svc.plan(); }
  // « Mes événements » : chaque personne du site (coach, entraîneur, président) ne voit que les événements où son nom est coché dans « Qui s'en occupe ? »
  @Roles(Role.COACH, Role.PRESIDENT, Role.TRAINER) @Get("mine") mine(@CurrentUser() u: AuthUser) { return this.svc.mine(u.id); }
  // Jours de cours habituels (jour + horaires) : chacun LIT les siens, mais seul le coach les place, pour lui-même ou pour un entraîneur
  @Roles(Role.COACH, Role.PRESIDENT, Role.TRAINER) @Get("my-schedule") mySchedule(@CurrentUser() u: AuthUser) { return this.svc.mySchedule(u.id); }
  @Roles(Role.COACH, Role.PRESIDENT) @Get("events-of/:userId") eventsOf(@Param("userId") id: string) { return this.svc.eventsOf(id); }
  @Roles(Role.COACH, Role.PRESIDENT) @Get("staff") staff() { return this.svc.staff(); }
  // Vue d'ensemble : tous les cours de tous les profs (lecture seule)
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU, Role.TRAINER) @Get("schedules") schedules() { return this.svc.allSchedules(); }
  @Roles(Role.COACH, Role.PRESIDENT) @Get("schedule/:userId") scheduleOf(@Param("userId") id: string) { return this.svc.scheduleOf(id); }
  @Roles(Role.COACH, Role.PRESIDENT) @Put("schedule/:userId") @HttpCode(200) setSchedule(@Param("userId") id: string, @Body() dto: ScheduleDto) { return this.svc.setSchedule(id, dto.items); }
  @Put("teams") @HttpCode(200) teams(@Body() dto: TeamCountsDto) { return this.svc.setTeams(dto.counts); }
  @Put("people") @HttpCode(200) people(@Body() dto: PeopleDto) { return this.svc.setPeople(dto.people); }
  @Put("events-order") @HttpCode(200) reorder(@Body() dto: ReorderDto) { return this.svc.reorder(dto.ids); }
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU) @Post("events") create(@Body() dto: ClubEventDto, @CurrentUser() u: AuthUser) { return this.svc.create(dto, u.role !== Role.COACH); }
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU) @Put("events/:id") @HttpCode(200) update(@Param("id") id: string, @Body() dto: ClubEventDto, @CurrentUser() u: AuthUser) { return this.svc.update(id, dto, u.role !== Role.COACH); }
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU) @Delete("events/:id") remove(@Param("id") id: string, @CurrentUser() u: AuthUser) { return this.svc.remove(id, u.role !== Role.COACH); }
  // Présences d'un stage : le COACH seul (noms d'enfants et d'adultes), pour retrouver les mêmes données sur son téléphone et son ordinateur
  @Roles(Role.COACH) @Get("stage") getStage() { return this.svc.getStage(); }
  @Roles(Role.COACH) @Put("stage") @HttpCode(200) setStage(@Body() dto: StageDto) { return this.svc.setStage(dto.data); }
  // Aide au tournoi d'une animation (rattachée à l'événement)
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU) @Get("tournoi/:id") getTournoi(@Param("id") id: string) { return this.svc.getTournoi(id); }
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU) @Put("tournoi/:id") @HttpCode(200) setTournoi(@Param("id") id: string, @Body() dto: TournoiDto) { return this.svc.setTournoi(id, dto.data); }
  @Roles(Role.COACH, Role.PRESIDENT, Role.BUREAU) @Delete("tournoi/:id") deleteTournoi(@Param("id") id: string) { return this.svc.deleteTournoi(id); }
}
