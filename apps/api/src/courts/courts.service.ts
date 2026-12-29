import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Role } from "@prisma/client";
import { AuthUser } from "../common/auth.types";
import { offDay } from "../profs/holidays";
import { addDays, nowParis, weekdayOf } from "../profs/planning";
import { PrismaService } from "../prisma/prisma.service";
import { COURSE_LABEL } from "../club/club.constants";
import { BAND_HOURS, Block, CLOSE_MIN, COURTS, DEFAULT_SETTINGS, EVENT_LABEL, GUEST_FEE, HORIZON_DAYS, OPEN_MIN, SLOT_MIN } from "./courts.constants";
import { BookDto, CourtSettingsDto } from "./courts.dto";

const validDate = (d: string) => { const x = new Date(`${d}T00:00:00Z`); return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d; };
const nameOf = (u?: { firstName: string | null; lastName: string | null } | null) => `${u?.firstName ?? ""} ${u?.lastName ?? ""}`.trim().replace(/\s+/g, " ") || "Adhérent";
const hh = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
const meets = (a: { start: number; end: number }, s: number, e: number) => a.start < e && a.end > s;
export const COURT_LABEL = (n: number) => `Court ${n}`;
export const SURFACE = (n: number) => (n <= 2 ? "terre battue" : "dur");

// Les terrains sont occupés par : les cours habituels des profs (avec leurs terrains), les événements du planning du club (tournois, stages, maintenance… avec leurs terrains et leurs moments), les cours particuliers, et les réservations des adhérents.
@Injectable()
export class CourtsService {
  constructor(private readonly prisma: PrismaService) {}

  async settings() {
    const row = await this.prisma.clubSetting.findUnique({ where: { key: "courtsSettings" } });
    const v = (row?.value ?? {}) as { lessonCourts?: number[]; coursesInHolidays?: boolean };
    return { lessonCourts: Array.isArray(v.lessonCourts) ? v.lessonCourts.filter((c) => COURTS.includes(c)) : DEFAULT_SETTINGS.lessonCourts, coursesInHolidays: v.coursesInHolidays === true };
  }
  async setSettings(dto: CourtSettingsDto) {
    const value = { lessonCourts: [...new Set(dto.lessonCourts)].sort(), coursesInHolidays: dto.coursesInHolidays };
    await this.prisma.clubSetting.upsert({ where: { key: "courtsSettings" }, update: { value }, create: { key: "courtsSettings", value } });
    return value;
  }

  // Les cours habituels ont lieu entre « début des cours » et « fin des cours » du planning du club (s'ils y sont placés)
  private async coursesRun(date: string, coursesInHolidays: boolean) {
    if (!coursesInHolidays && offDay(date)) return false;
    const marks = await this.prisma.clubEvent.findMany({ where: { kind: { in: ["DEBUT_COURS", "FIN_COURS"] }, tentative: false } });
    const bounds = marks.map((e) => (e.kind === "DEBUT_COURS" ? { d: e.startDate, on: true } : { d: addDays(e.endDate, 1), on: false })).filter((b) => b.d <= date).sort((a, b) => a.d.localeCompare(b.d));
    const last = bounds[bounds.length - 1];
    return !last || last.on;
  }

  async blocks(date: string): Promise<Block[]> {
    const st = await this.settings();
    const out: Block[] = [];
    // 1. cours habituels des profs
    if (await this.coursesRun(date, st.coursesInHolidays)) {
      const wd = weekdayOf(date);
      const rows = await this.prisma.clubSetting.findMany({ where: { key: { startsWith: "schedule:" } } });
      const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.key.slice(9)) } }, select: { id: true, firstName: true } });
      const first = new Map(users.map((u) => [u.id, u.firstName ?? ""]));
      for (const r of rows) {
        const prof = first.get(r.key.slice(9)) ?? "";
        for (const i of (Array.isArray(r.value) ? r.value : []) as { weekday: number; start: string; end: string; label?: string; kind?: string; courts?: number[] }[]) {
          if (i.weekday !== wd || !i.courts?.length) continue;
          const s = Number(i.start.slice(0, 2)) * 60 + Number(i.start.slice(3, 5)), e = Number(i.end.slice(0, 2)) * 60 + Number(i.end.slice(3, 5));
          for (const c of i.courts) out.push({ court: c, start: s, end: e, kind: "COURS", reason: `${i.label || COURSE_LABEL[i.kind ?? ""] || "Cours du club"}${prof ? ` (${prof})` : ""}` });
        }
      }
    }
    // 2. événements du planning du club (validés, avec des terrains) ; la bulle montée est un décor, elle ne bloque rien
    const events = await this.prisma.clubEvent.findMany({ where: { startDate: { lte: date }, endDate: { gte: date }, tentative: false } });
    for (const e of events) {
      if (e.kind === "BULLE" || !e.courts.length || e.skipDays.includes(date)) continue;
      const ranges = e.bands.length ? e.bands.map((b) => BAND_HOURS[b]).filter(Boolean) : [[OPEN_MIN, CLOSE_MIN] as [number, number]];
      for (const [s, en] of ranges) for (const c of e.courts) out.push({ court: c, start: s, end: en, kind: "EVENEMENT", reason: e.title || EVENT_LABEL[e.kind] || "Événement du club" });
    }
    // 3. cours particuliers : chacun occupe UN des terrains réservés à cet usage (réglage du coach)
    const lessons = await this.prisma.lessonRequest.findMany({ where: { status: { in: ["BOOKED", "ACCEPTED", "PROPOSED"] }, finalSlot: { path: ["date"], equals: date } }, select: { finalSlot: true } });
    const times = lessons.map((l) => (l.finalSlot as { time?: string } | null)?.time).filter((t): t is string => !!t).sort();
    for (const t of times) {
      const s = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), e = s + 60;
      const free = st.lessonCourts.find((c) => !out.some((b) => b.court === c && meets(b, s, e)));
      if (free) out.push({ court: free, start: s, end: e, kind: "PARTICULIER", reason: "Cours particulier" });
    }
    return out;
  }

  private async activeOf(userId: string) {
    const now = nowParis();
    return this.prisma.courtBooking.findFirst({ where: { bookerId: userId, OR: [{ date: { gt: now.date } }, { date: now.date, endMin: { gt: now.minutes } }] }, orderBy: [{ date: "asc" }, { startMin: "asc" }] });
  }

  private async me(u: AuthUser) {
    const row = await this.prisma.user.findUnique({ where: { id: u.id }, select: { courtAccess: true, role: true } });
    return { role: u.role, access: u.role === Role.ADULT ? !!row?.courtAccess : true };
  }

  async plan(u: AuthUser, dateArg?: string) {
    const now = nowParis();
    const date = dateArg || now.date;
    if (!validDate(date)) throw new BadRequestException("Date invalide.");
    const me = await this.me(u);
    if (u.role === Role.ADULT) {
      if (!me.access) throw new ForbiddenException("Ton accès aux terrains n'est pas encore activé : demande-le au club.");
      if (date < now.date || date > addDays(now.date, HORIZON_DAYS)) throw new BadRequestException(`On réserve au plus ${HORIZON_DAYS} jours à l'avance.`);
    } else if (date < addDays(now.date, -400) || date > addDays(now.date, 400)) throw new BadRequestException("Date trop éloignée.");
    const blocks = await this.blocks(date);
    const bookings = await this.prisma.courtBooking.findMany({ where: { date }, include: { booker: { select: { firstName: true, lastName: true } }, partner: { select: { firstName: true, lastName: true } } } });
    const staff = u.role !== Role.ADULT;
    const hours: number[] = [];
    for (let m = OPEN_MIN; m + SLOT_MIN <= CLOSE_MIN; m += SLOT_MIN) hours.push(m);
    const cells = COURTS.map((court) => hours.map((start) => {
      const end = start + SLOT_MIN;
      const bk = bookings.find((b) => b.court === court && b.startMin === start);
      const blk = blocks.find((b) => b.court === court && meets(b, start, end));
      if (bk) {
        const who = [nameOf(bk.booker), bk.partner ? nameOf(bk.partner) : `${bk.guestName} (extérieur)`];
        return { court, start, state: "booked" as const, who, mine: bk.bookerId === u.id || bk.partnerId === u.id, bookingId: bk.bookerId === u.id || staff ? bk.id : undefined, ...(blk ? { conflict: blk.reason } : {}) };
      }
      if (blk) return { court, start, state: "blocked" as const, reason: blk.reason, kind: blk.kind };
      if (date === now.date && start <= now.minutes) return { court, start, state: "past" as const, reason: "Déjà commencé" };
      return { court, start, state: "free" as const };
    }));
    const active = u.role === Role.ADULT ? await this.activeOf(u.id) : null;
    return {
      date, today: now.date, minDate: u.role === Role.ADULT ? now.date : addDays(now.date, -400), maxDate: u.role === Role.ADULT ? addDays(now.date, HORIZON_DAYS) : addDays(now.date, 400),
      courts: COURTS.map((n) => ({ n, label: COURT_LABEL(n), surface: SURFACE(n) })), hours, cells, canBook: u.role === Role.ADULT && me.access, guestFee: GUEST_FEE, horizonDays: HORIZON_DAYS,
      active: active ? { id: active.id, date: active.date, start: active.startMin, court: active.court } : null,
    };
  }

  async partners(u: AuthUser) {
    const me = await this.me(u);
    if (!me.access) throw new ForbiddenException("Ton accès aux terrains n'est pas encore activé : demande-le au club.");
    const list = await this.prisma.user.findMany({ where: { role: Role.ADULT, courtAccess: true, deletedAt: null, id: { not: u.id } }, select: { id: true, firstName: true, lastName: true } });
    return list.map((x) => ({ id: x.id, name: nameOf(x) })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }

  async book(u: AuthUser, dto: BookDto) {
    const me = await this.me(u);
    if (!me.access) throw new ForbiddenException("Ton accès aux terrains n'est pas encore activé : demande-le au club.");
    const now = nowParis();
    if (!validDate(dto.date) || dto.date < now.date) throw new BadRequestException("Choisis un jour d'aujourd'hui ou à venir.");
    if (dto.date > addDays(now.date, HORIZON_DAYS)) throw new BadRequestException(`On réserve au plus ${HORIZON_DAYS} jours à l'avance.`);
    if (dto.start < OPEN_MIN || dto.start + SLOT_MIN > CLOSE_MIN || (dto.start - OPEN_MIN) % SLOT_MIN) throw new BadRequestException("Ce créneau n'existe pas : les terrains se réservent par heures pleines, de 9 h à 22 h.");
    if (dto.date === now.date && dto.start <= now.minutes) throw new BadRequestException("Ce créneau est déjà commencé.");
    const hasPartner = !!dto.partnerId, hasGuest = !!dto.guestName;
    if (hasPartner === hasGuest) throw new BadRequestException("Choisis avec qui tu joues : un autre adhérent, ou un joueur extérieur au club.");
    const end = dto.start + SLOT_MIN;
    const active = await this.activeOf(u.id);
    if (active) throw new ConflictException(`Tu as déjà une réservation en cours (le ${active.date.split("-").reverse().join("/")} à ${hh(active.startMin)}, court ${active.court}). Tu pourras en faire une autre quand elle sera terminée.`);
    const blocked = (await this.blocks(dto.date)).find((b) => b.court === dto.court && meets(b, dto.start, end));
    if (blocked) throw new ConflictException(`Ce terrain n'est pas disponible : ${blocked.reason}.`);
    let partnerId: string | null = null;
    if (hasPartner) {
      if (dto.partnerId === u.id) throw new BadRequestException("Tu ne peux pas jouer contre toi-même : choisis un autre adhérent.");
      const p = await this.prisma.user.findFirst({ where: { id: dto.partnerId, role: Role.ADULT, courtAccess: true, deletedAt: null }, select: { id: true } });
      if (!p) throw new BadRequestException("Ce partenaire n'est pas un adhérent autorisé à réserver : choisis-le dans la liste.");
      partnerId = p.id;
    }
    // Personne ne joue sur deux terrains en même temps
    for (const who of [u.id, partnerId].filter((x): x is string => !!x)) {
      const clash = await this.prisma.courtBooking.findFirst({ where: { date: dto.date, startMin: dto.start, OR: [{ bookerId: who }, { partnerId: who }] } });
      if (clash) throw new ConflictException(who === u.id ? "Tu joues déjà à cette heure-là sur un autre terrain." : "Ton partenaire joue déjà à cette heure-là sur un autre terrain.");
    }
    try {
      const b = await this.prisma.courtBooking.create({ data: { court: dto.court, date: dto.date, startMin: dto.start, endMin: end, bookerId: u.id, partnerId, guestName: hasGuest ? dto.guestName! : "", guestFee: hasGuest ? GUEST_FEE : 0 } });
      return { id: b.id, court: b.court, date: b.date, start: b.startMin, end: b.endMin, guestFee: b.guestFee };
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") throw new ConflictException("Ce terrain vient d'être réservé par quelqu'un d'autre : choisis un autre créneau.");
      throw e;
    }
  }

  async cancel(u: AuthUser, id: string) {
    const b = await this.prisma.courtBooking.findUnique({ where: { id } });
    if (!b) throw new NotFoundException("Réservation introuvable.");
    if (u.role === Role.ADULT) {
      if (b.bookerId !== u.id) throw new NotFoundException("Réservation introuvable.");
      const now = nowParis();
      if (b.date < now.date || (b.date === now.date && b.startMin <= now.minutes)) throw new BadRequestException("Cette réservation est déjà commencée : elle ne peut plus être annulée.");
    }
    await this.prisma.courtBooking.delete({ where: { id } });
    return { ok: true };
  }

  // Les adultes dont le coach décide s'ils peuvent réserver (le coach voit l'e-mail pour les reconnaître, le président non)
  async members(u: AuthUser) {
    const list = await this.prisma.user.findMany({ where: { role: Role.ADULT, deletedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, firstName: true, lastName: true, email: true, clubMember: true, courtAccess: true, createdAt: true } });
    return list.map((x) => ({ id: x.id, name: nameOf(x), named: !!(x.firstName || x.lastName), clubMember: x.clubMember, access: x.courtAccess, createdAt: x.createdAt, ...(u.role === Role.COACH ? { email: x.email } : {}) }));
  }
  async setAccess(id: string, access: boolean) {
    const user = await this.prisma.user.findFirst({ where: { id, role: Role.ADULT, deletedAt: null }, select: { id: true } });
    if (!user) throw new NotFoundException("Adulte introuvable.");
    await this.prisma.user.update({ where: { id }, data: { courtAccess: access } });
    if (!access) { const now = nowParis(); await this.prisma.courtBooking.deleteMany({ where: { bookerId: id, OR: [{ date: { gt: now.date } }, { date: now.date, startMin: { gt: now.minutes } }] } }); }
    return { ok: true };
  }

  // Joueurs extérieurs au club : 10 € à encaisser (aucun paiement sur le site)
  async guests() {
    const now = nowParis();
    const list = await this.prisma.courtBooking.findMany({ where: { guestName: { not: "" }, date: { gte: addDays(now.date, -90) } }, orderBy: [{ date: "desc" }, { startMin: "desc" }], include: { booker: { select: { firstName: true, lastName: true } } } });
    return list.map((b) => ({ id: b.id, date: b.date, start: b.startMin, court: b.court, guestName: b.guestName, fee: b.guestFee, paid: b.guestPaid, booker: nameOf(b.booker) }));
  }
  async setPaid(id: string, paid: boolean) {
    const b = await this.prisma.courtBooking.findUnique({ where: { id }, select: { guestName: true } });
    if (!b || !b.guestName) throw new NotFoundException("Réservation introuvable.");
    await this.prisma.courtBooking.update({ where: { id }, data: { guestPaid: paid } });
    return { ok: true };
  }
}
