import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { MAX_PLAYERS, Poll, POLLS } from "./dispo.constants";
import { AnswerDto } from "./dispo.dto";

// Un enregistrement par joueur (clé « dispo:<sondage>:<prénom simplifié> ») : deux joueurs qui répondent en même temps ne s'écrasent jamais.
interface Row { name: string; a: Record<string, string>; t: string; updatedAt: string }
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const NAME = /^[\p{L}][\p{L}\p{M}' .-]{0,39}$/u;

@Injectable()
export class DispoService {
  constructor(private readonly prisma: PrismaService) {}
  poll(slug: string): Poll { const p = Object.prototype.hasOwnProperty.call(POLLS, slug) ? POLLS[slug] : undefined; if (!p) throw new NotFoundException("Sondage introuvable"); return p; }
  list() { return Object.values(POLLS).map((p) => ({ slug: p.slug, title: p.title, sub: p.sub })); }

  async submit(slug: string, dto: AnswerDto) {
    const p = this.poll(slug);
    const name = String(dto.name ?? "").replace(/\s+/g, " ").trim();
    if (!name || !NAME.test(name)) throw new BadRequestException("Écris ton prénom (des lettres seulement).");
    const id = norm(name); if (!id) throw new BadRequestException("Écris ton prénom (des lettres seulement).");
    const ids = new Set(p.matches.map((m) => m.id)), a: Record<string, string> = {};
    for (const [k, v] of Object.entries(dto.answers ?? {})) if (ids.has(k) && (v === "y" || v === "n" || v === "m")) a[k] = v;
    if (!Object.keys(a).length) throw new BadRequestException("Choisis au moins une réponse.");
    const key = `dispo:${slug}:${id}`;
    const exists = await this.prisma.clubSetting.findUnique({ where: { key } });
    if (!exists && (await this.prisma.clubSetting.count({ where: { key: { startsWith: `dispo:${slug}:` } } })) >= MAX_PLAYERS) throw new BadRequestException("Le sondage est complet : préviens le capitaine.");
    const now = new Date().toISOString(), value: Row = { name, a, t: now, updatedAt: now };
    await this.prisma.clubSetting.upsert({ where: { key }, create: { key, value: value as object }, update: { value: value as object } });
    return { ok: true };
  }

  async results(slug: string) {
    const poll = this.poll(slug);
    const rows = (await this.prisma.clubSetting.findMany({ where: { key: { startsWith: `dispo:${slug}:` } } })).map((r) => { const v = r.value as unknown as Row; return { key: r.key.slice(`dispo:${slug}:`.length), name: v.name, a: v.a, t: v.t }; });
    rows.sort((x, y) => x.name.localeCompare(y.name, "fr"));
    return { poll, rows };
  }
  async removeOne(slug: string, key: string) { this.poll(slug); await this.prisma.clubSetting.deleteMany({ where: { key: `dispo:${slug}:${key}` } }); return { ok: true }; }
  async clear(slug: string) { this.poll(slug); const r = await this.prisma.clubSetting.deleteMany({ where: { key: { startsWith: `dispo:${slug}:` } } }); return { removed: r.count }; }
}
