import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { nowParis } from "../profs/planning";
import { clashesWith, CLAY_COURTS, COURSE_LABEL, COURTS, MAX_TEAMS, PlanEvent, TEAM_CATS } from "./club.constants";
import { PersonDto } from "./club.dto";
import { sanitizeTournoi } from "./tournoi";
import { ClubEventDto } from "./club.dto";

const validDate = (d: string) => { const x = new Date(`${d}T00:00:00Z`); return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d; };
const uniq = <T,>(a: T[] | undefined) => [...new Set(a ?? [])];

// Planning prévisionnel du club : réservé au coach. Un événement = un type, des jours, des moments, des courts, des équipes et des responsables. Aucune donnée d'enfant.
@Injectable()
export class ClubService {
  constructor(private readonly prisma: PrismaService) {}

  private async counts(): Promise<Record<string, number>> {
    const row = await this.prisma.clubSetting.findUnique({ where: { key: "teamCounts" } });
    const saved = (row?.value ?? {}) as Record<string, number>;
    return Object.fromEntries(TEAM_CATS.map(([k, n]) => [k, Number.isInteger(saved[k]) ? saved[k] : n]));
  }

  // Bénévoles, membres du bureau et autres personnes à affecter (noms saisis une seule fois par le coach)
  private async people(): Promise<{ name: string; role: string }[]> {
    const row = await this.prisma.clubSetting.findUnique({ where: { key: "people" } });
    return Array.isArray(row?.value) ? (row!.value as { name: string; role: string }[]) : [];
  }

  async setPeople(list: PersonDto[]) {
    const seen = new Set<string>(); const out: { name: string; role: string }[] = [];
    for (const p of list) {
      const name = p.name.trim().replace(/\s+/g, " ");
      if (!name) throw new BadRequestException("Un nom est vide.");
      if (seen.has(name.toLowerCase())) throw new BadRequestException(`« ${name} » est écrit deux fois.`);
      seen.add(name.toLowerCase()); out.push({ name, role: p.role });
    }
    await this.prisma.clubSetting.upsert({ where: { key: "people" }, update: { value: out }, create: { key: "people", value: out } });
    return out;
  }

  // Les événements où cette personne est cochée dans « Qui s'en occupe ? » : l'événement ne garde que des NOMS, on reconnaît donc « prénom », « prénom nom » ou « prénom (moi) » (sans tenir compte des accents ni des majuscules) ;
  // si le compte n'a pas de nom de famille, « prénom + quelque chose » est aussi accepté. Seulement les événements pas encore finis, et rien d'autre du planning.
  async mine(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true } });
    const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[-\s]+/g, " ");
    const first = norm(u?.firstName ?? ""), last = norm(u?.lastName ?? "");
    if (!first) return [];
    const same = (w: string) => { const n = norm(w); return n === first || n === `${first} (moi)` || (!!last && n === `${first} ${last}`) || (!last && n.startsWith(`${first} `)); };
    const today = nowParis().date;
    const events = await this.prisma.clubEvent.findMany({ where: { endDate: { gte: today } }, orderBy: [{ startDate: "asc" }, { position: "asc" }] });
    return events.filter((e) => e.who.some(same)).map((e) => ({ id: e.id, kind: e.kind, title: e.title, startDate: e.startDate, endDate: e.endDate, bands: e.bands, courts: e.courts, teams: e.teams, time: e.time, place: e.place, audience: e.audience, note: e.note }));
  }

  // Pour le coach et le président : les événements d'un prof (affichés dans le « Planning des profs »)
  async eventsOf(userId: string) { await this.staffOrFail(userId); return this.mine(userId); }

  // Jours de cours habituels de la personne (gardés dans les réglages, une ligne par personne)
  async mySchedule(userId: string) {
    const row = await this.prisma.clubSetting.findUnique({ where: { key: `schedule:${userId}` } });
    return Array.isArray(row?.value) ? row!.value : [];
  }

  // Les personnes dont le coach ou le président peut placer les cours du club (prénom seulement, pas d'e-mail)
  async staff() {
    const users = await this.prisma.user.findMany({ where: { role: { in: ["TRAINER", "COACH"] }, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, firstName: true, lastName: true, role: true } });
    return users.map((u) => ({ id: u.id, firstName: u.firstName ?? "", lastName: u.lastName ?? "", role: u.role }));
  }

  async scheduleOf(userId: string) { await this.staffOrFail(userId); return this.mySchedule(userId); }

  private async staffOrFail(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, deletedAt: true } });
    if (!u || u.deletedAt || (u.role !== "TRAINER" && u.role !== "COACH")) throw new NotFoundException("Personne introuvable.");
  }

  // Tous les cours du club de tous les profs d'un coup (vue d'ensemble, lecture seule)
  async allSchedules() {
    const staff = await this.staff();
    const rows = await this.prisma.clubSetting.findMany({ where: { key: { startsWith: "schedule:" } } });
    const byId = new Map(rows.map((r) => [r.key.slice("schedule:".length), Array.isArray(r.value) ? r.value : []]));
    return staff.map((u) => ({ ...u, items: byId.get(u.id) ?? [] }));
  }

  async setSchedule(userId: string, items: { weekday: number; start: string; end: string; label?: string; kind?: string; courts?: number[] }[]) {
    await this.staffOrFail(userId);
    const out = items.map((i) => ({ weekday: i.weekday, start: i.start, end: i.end, label: (i.label ?? "").trim().replace(/\s+/g, " "), ...(i.kind ? { kind: i.kind } : {}), ...(i.courts?.length ? { courts: [...new Set(i.courts)].filter((c) => COURTS.includes(c)).sort() } : {}) }));
    if (out.some((i) => i.end <= i.start)) throw new BadRequestException("L'heure de fin doit être après l'heure de début.");
    const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    if (out.some((i) => "kind" in i && (m(i.start) % 30 || m(i.end) % 30))) throw new BadRequestException("Un cours du club commence et finit à l'heure ou à la demi-heure.");
    for (const a of out) for (const b of out) if (a !== b && a.weekday === b.weekday && m(a.start) < m(b.end) && m(a.end) > m(b.start)) throw new BadRequestException("Deux cours se chevauchent ce jour-là : déplace ou supprime l'un des deux.");
    // Un même terrain ne peut pas accueillir deux cours en même temps, même chez deux profs différents
    const others = (await this.allSchedules()).filter((u) => u.id !== userId);
    const DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
    for (const a of out) for (const c of ("courts" in a ? a.courts : []) as number[]) for (const o of others) for (const b of o.items as { weekday: number; start: string; end: string; label?: string; kind?: string; courts?: number[] }[]) {
      if (b.weekday === a.weekday && (b.courts ?? []).includes(c) && m(a.start) < m(b.end) && m(a.end) > m(b.start))
        throw new BadRequestException(`Le court ${c} est déjà pris le ${DAYS[a.weekday]} de ${b.start.replace(":", " h ")} à ${b.end.replace(":", " h ")} par ${o.firstName || "un autre prof"} (${b.label || COURSE_LABEL[b.kind ?? ""] || "cours"}).`);
    }
    await this.prisma.clubSetting.upsert({ where: { key: `schedule:${userId}` }, update: { value: out }, create: { key: `schedule:${userId}`, value: out } });
    return out;
  }

  async plan() {
    const events = await this.prisma.clubEvent.findMany({ orderBy: [{ startDate: "asc" }, { position: "asc" }, { createdAt: "asc" }] });
    return { events, teamCounts: await this.counts(), people: await this.people() };
  }

  // Ordre d'une case du calendrier : la liste des identifiants dans le nouvel ordre (glisser-déposer)
  async reorder(ids: string[]) {
    const list = [...new Set(ids)];
    if (list.length < 2) throw new BadRequestException("Il faut au moins deux événements pour changer l'ordre.");
    const found = await this.prisma.clubEvent.count({ where: { id: { in: list } } });
    if (found !== list.length) throw new NotFoundException("Un événement n'existe plus : recharge la page.");
    await this.prisma.$transaction(list.map((id, i) => this.prisma.clubEvent.update({ where: { id }, data: { position: i } })));
    return { ok: true };
  }

  async setTeams(counts: Record<string, number>) {
    const keys = TEAM_CATS.map(([k]) => k);
    const merged = await this.counts();
    for (const [k, v] of Object.entries(counts)) {
      if (!keys.includes(k)) throw new BadRequestException("Catégorie d'équipes inconnue.");
      if (!Number.isInteger(v) || v < 0 || v > MAX_TEAMS) throw new BadRequestException(`Le nombre d'équipes doit être entre 0 et ${MAX_TEAMS}.`);
      merged[k] = v;
    }
    await this.prisma.clubSetting.upsert({ where: { key: "teamCounts" }, update: { value: merged }, create: { key: "teamCounts", value: merged } });
    return merged;
  }

  private async clean(dto: ClubEventDto): Promise<PlanEvent> {
    if (!validDate(dto.startDate) || !validDate(dto.endDate)) throw new BadRequestException("Date invalide.");
    if (dto.endDate < dto.startDate) throw new BadRequestException("Le dernier jour doit être après le premier.");
    const courts = uniq(dto.courts).sort();
    const teams = uniq(dto.teams);
    const counts = await this.counts();
    for (const t of teams) { const [cat, n] = t.split("#"); if (!(cat in counts) || Number(n) < 1 || Number(n) > counts[cat]) throw new BadRequestException("Cette équipe n'existe pas dans « Mes équipes »."); }
    if (dto.kind === "EQUIPES" && teams.length === 0) throw new BadRequestException("Choisis au moins une équipe.");
    if (dto.kind !== "EQUIPES" && teams.length) throw new BadRequestException("Les équipes ne servent que pour un match par équipes.");
    if (dto.kind === "TERRE_BATTUE" && courts.some((c) => !CLAY_COURTS.includes(c))) throw new BadRequestException("La réfection concerne les courts en terre battue (1 et 2).");
    return { kind: dto.kind, startDate: dto.startDate, endDate: dto.endDate, bands: uniq(dto.bands), courts, teams, title: (dto.title ?? "").trim() };
  }

  private async check(ev: PlanEvent, dto: ClubEventDto, exceptId?: string) {
    const others = (await this.prisma.clubEvent.findMany({ where: { startDate: { lte: ev.endDate }, endDate: { gte: ev.startDate } } })).filter((o) => o.id !== exceptId);
    const clashes = clashesWith(ev, others);
    if (clashes.length && !dto.allowConflict) throw new ConflictException({ message: `Conflit : ${clashes[0].why}.`, clashes });
  }

  // Infos de l'affiche : si le champ n'est pas envoyé (ex. simple ⭐), on garde ce qui est déjà enregistré
  private posterData(dto: ClubEventDto) {
    const d: { time?: string; place?: string; signup?: string; formulas?: { label: string; price: string; priceMember?: string; detail?: string; group?: string }[]; audience?: string; bring?: string } = {};
    if (dto.time !== undefined) d.time = dto.time.trim();
    if (dto.place !== undefined) d.place = dto.place.trim();
    if (dto.signup !== undefined) d.signup = dto.signup.trim();
    if (dto.audience !== undefined) d.audience = dto.audience.trim();
    if (dto.bring !== undefined) d.bring = dto.bring.trim();
    if (dto.formulas !== undefined) d.formulas = dto.formulas.map((f) => ({ label: f.label.trim(), price: f.price.trim(), priceMember: (f.priceMember ?? "").trim(), detail: (f.detail ?? "").trim(), group: (f.group ?? "").trim() })).filter((f) => f.label || f.price || f.priceMember);
    return d;
  }

  // jours sans événement : seulement des dates DANS la période, sans doublon, et jamais tous les jours
  private skip(dto: ClubEventDto): string[] {
    const all = [...new Set(dto.skipDays ?? [])].filter((d) => d >= dto.startDate && d <= dto.endDate).sort();
    const nb = Math.round((Date.parse(dto.endDate) - Date.parse(dto.startDate)) / 86400000) + 1;
    if (all.length >= nb) throw new BadRequestException("Il faut garder au moins un jour.");
    return all;
  }

  // bureau : tout ce qu'il place est PRÉVISIONNEL et jamais « mis en avant » (seul le coach valide)
  async create(dto: ClubEventDto, bureau = false) {
    const ev = await this.clean(dto); await this.check(ev, dto);
    return this.prisma.clubEvent.create({ data: { ...ev, title: ev.title ?? "", who: uniq(dto.who).map((s) => s.trim()).filter(Boolean), note: dto.note ?? "", featured: !bureau && dto.featured === true, tentative: bureau || dto.tentative === true, skipDays: this.skip(dto), ...this.posterData(dto) } });
  }

  async update(id: string, dto: ClubEventDto, bureau = false) {
    const cur = await this.prisma.clubEvent.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException("Événement introuvable");
    if (bureau && !cur.tentative) {
      // événement validé : le bureau ne touche qu'aux textes de l'AFFICHE (nom, description, horaires, lieu, tarifs…), jamais aux dates ni au reste
      if (dto.kind !== cur.kind || dto.startDate !== cur.startDate || dto.endDate !== cur.endDate) throw new ForbiddenException("Cet événement est validé : seuls le coach et le président peuvent changer ses dates.");
      return this.prisma.clubEvent.update({ where: { id }, data: { title: (dto.title ?? "").trim(), note: dto.note ?? "", ...this.posterData(dto) } });
    }
    const ev = await this.clean(dto); await this.check(ev, dto, id);
    return this.prisma.clubEvent.update({ where: { id }, data: { ...ev, title: ev.title ?? "", who: uniq(dto.who).map((s) => s.trim()).filter(Boolean), note: dto.note ?? "", featured: bureau ? cur.featured : dto.featured === true, ...(bureau ? { tentative: true } : dto.tentative !== undefined ? { tentative: dto.tentative } : {}), ...(dto.skipDays !== undefined ? { skipDays: this.skip(dto) } : {}), ...this.posterData(dto) } });
  }

  async remove(id: string, bureau = false) {
    // bureau : seulement un événement encore prévisionnel
    if (bureau) { const cur = await this.prisma.clubEvent.findUnique({ where: { id } }); if (cur && !cur.tentative) throw new ForbiddenException("Cet événement est validé : seul le coach peut le supprimer."); }
    const r = await this.prisma.clubEvent.deleteMany({ where: { id } });
    if (!r.count) throw new NotFoundException("Événement introuvable");
    await this.prisma.clubSetting.deleteMany({ where: { key: `tournoi:${id}` } }); // le tournoi amical rattaché disparaît avec son animation
    return { deleted: true };
  }

  // ----- Tournoi amical d'une animation (rattaché à l'événement ; coach, président et bureau) -----
  private async tournoiEvent(id: string) {
    const ev = await this.prisma.clubEvent.findUnique({ where: { id } });
    if (!ev) throw new NotFoundException("Événement introuvable");
    if (ev.kind !== "ANIMATION") throw new BadRequestException("L'aide au tournoi est réservée aux animations.");
    return ev;
  }
  // Présences d'un stage (coach seul) : gardées telles quelles mais bornées ; la plus récente (champ t) gagne côté site
  async getStage() {
    const row = await this.prisma.clubSetting.findUnique({ where: { key: "stage" } });
    const v = row?.value as { data?: unknown; updatedAt?: string } | null | undefined;
    return { data: v?.data ?? null, updatedAt: v?.updatedAt ?? null };
  }
  async setStage(raw: unknown) {
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const arr = (x: unknown, max: number) => (Array.isArray(x) ? x.slice(0, max) : []);
    const rec = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
    const data = {
      people: arr(o.people, 400), days: arr(o.days, 14).filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)),
      title: String(o.title ?? "Stage").slice(0, 120), pres: rec(o.pres), paid: rec(o.paid), notes: rec(o.notes),
      t: Number.isFinite(Number(o.t)) ? Number(o.t) : Date.now(),
    };
    if (JSON.stringify(data).length > 900_000) throw new BadRequestException("Ces données sont trop volumineuses.");
    const value = { data, updatedAt: new Date().toISOString() } as object;
    await this.prisma.clubSetting.upsert({ where: { key: "stage" }, update: { value }, create: { key: "stage", value } });
    return { saved: true, updatedAt: (value as { updatedAt: string }).updatedAt };
  }
  async getTournoi(id: string) {
    await this.tournoiEvent(id);
    const row = await this.prisma.clubSetting.findUnique({ where: { key: `tournoi:${id}` } });
    const v = row?.value as { data?: unknown; updatedAt?: string } | null | undefined;
    return { data: v?.data ?? null, updatedAt: v?.updatedAt ?? null };
  }
  async setTournoi(id: string, raw: unknown) {
    await this.tournoiEvent(id);
    const data = sanitizeTournoi(raw);
    const value = { data, updatedAt: new Date().toISOString() } as object;
    await this.prisma.clubSetting.upsert({ where: { key: `tournoi:${id}` }, update: { value }, create: { key: `tournoi:${id}`, value } });
    return { saved: true, updatedAt: (value as { updatedAt: string }).updatedAt };
  }
  async deleteTournoi(id: string) {
    await this.tournoiEvent(id);
    await this.prisma.clubSetting.deleteMany({ where: { key: `tournoi:${id}` } });
    return { deleted: true };
  }
}
