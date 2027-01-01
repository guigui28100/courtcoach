import { Body, Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Role } from "@prisma/client";
import { Public, Roles } from "../common/decorators";
import { AnswerDto } from "./dispo.dto";
import { DispoService } from "./dispo.service";

// Disponibilités des joueurs : PUBLIC pour répondre (un prénom + oui / non / peut-être, jamais de liste des autres joueurs), COACH SEUL pour lire.
@Controller("dispo")
export class DispoController {
  constructor(private readonly svc: DispoService) {}
  @Roles(Role.COACH) @Get() list() { return this.svc.list(); }
  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get(":slug") poll(@Param("slug") slug: string) { return this.svc.poll(slug); }
  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post(":slug") submit(@Param("slug") slug: string, @Body() dto: AnswerDto) { return this.svc.submit(slug, dto); }
  @Roles(Role.COACH) @Get(":slug/results") results(@Param("slug") slug: string) { return this.svc.results(slug); }
  @Roles(Role.COACH) @Delete(":slug/results") clear(@Param("slug") slug: string) { return this.svc.clear(slug); }
  @Roles(Role.COACH) @Delete(":slug/results/:key") removeOne(@Param("slug") slug: string, @Param("key") key: string) { return this.svc.removeOne(slug, key); }
}
