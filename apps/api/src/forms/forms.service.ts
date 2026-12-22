import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { cleanForm, FField, FormConfig, formTemplate, Line, priceLines, totalOf } from "../inscriptions/config";

const MAX_RESPONSES = 3000, MAX_FORMS = 60;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/[ \t]+/g, " ").slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, PHONE = /^[0-9 +().-]{6,20}$/;
const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
const slugOf = (t: string) => (t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "formulaire") + "-" + randomBytes(3).toString("hex");
const refOf = (id: string) => id.slice(-6).toUpperCase();

// Vérifie la réponse à un champ libre et renvoie sa valeur propre (texte)
function answer(f: FField, raw: unknown, who: string): string {
  if (f.type === "info") return "";
  let v = "";
  if (f.type === "multi") { const list = (Array.isArray(raw) ? raw : []).map((x) => str(x, 80)); if (list.some((x) => !f.options.includes(x))) throw new BadRequestException(`${who}« ${f.label} » : choix inconnu.`); v = [...new Set(list)].join(" | "); }
  else if (f.type === "select") { v = str(raw, 80); if (v && !f.options.includes(v)) throw new BadRequestException(`${who}« ${f.label} » : choix inconnu.`); }
  else if (f.type === "yesno") v = raw === true || raw === "oui" ? "oui" : raw === false || raw === "non" ? "non" : "";
  else if (f.type === "number") { v = str(raw, 20); if (v && !Number.isFinite(Number(v.replace(",", ".")))) throw new BadRequestException(`${who}« ${f.label} » : écris un nombre.`); }
  else if (f.type === "date") { v = str(raw, 10); if (v && !validDate(v)) throw new BadRequestException(`${who}« ${f.label} » : date incorrecte.`); }
  else v = str(raw, f.type === "longtext" ? 800 : 200);
  if (f.required && !v) throw new BadRequestException(`${who}réponds à « ${f.label} ».`);
  return v;
}

// Formulaires libres du coach (stages, animations…) : le coach décide de tout ; le prix est TOUJOURS recalculé ici.
@Injectable()
export class FormsService {
  constructor(private readonly prisma: PrismaService) {}

  private cfg(row: { config: unknown }) { return cleanForm(row.config); }

  async list() {
    const forms = await this.prisma.customForm.findMany({ orderBy: { createdAt: "desc" } });
    const counts = await this.prisma.formResponse.groupBy({ by: ["formId"], _count: { _all: true } });
    return forms.map((f) => { const c = this.cfg(f); return { id: f.id, slug: f.slug, title: c.title, open: c.open, count: counts.find((x) => x.formId === f.id)?._count._all ?? 0, createdAt: f.createdAt }; });
  }
  async create(title: string, template: string) {
    if ((await this.prisma.customForm.count()) >= MAX_FORMS) throw new ConflictException("Trop de formulaires : supprime les anciens.");
    const t = str(title, 100) || "Nouveau formulaire";
    const row = await this.prisma.customForm.create({ data: { slug: slugOf(t), config: formTemplate(template, t) as object } });
    return { id: row.id, slug: row.slug };
  }
  async admin(id: string) {
    const f = await this.prisma.customForm.findUnique({ where: { id } }); if (!f) throw new NotFoundException("Formulaire introuvable.");
    const rows = await this.prisma.formResponse.findMany({ where: { formId: id }, orderBy: { createdAt: "desc" }, take: MAX_RESPONSES });
    return { id: f.id, slug: f.slug, config: this.cfg(f), responses: rows.map((r) => ({ id: r.id, ref: refOf(r.id), createdAt: r.createdAt, status: r.status, note: r.note, total: r.total, data: r.data })) };
  }
  async setConfig(id: string, raw: unknown) {
    const f = await this.prisma.customForm.findUnique({ where: { id } }); if (!f) throw new NotFoundException("Formulaire introuvable.");
    const c = cleanForm(raw); await this.prisma.customForm.update({ where: { id }, data: { config: c as object } }); return c;
  }
  async remove(id: string) {
    const f = await this.prisma.customForm.findUnique({ where: { id } }); if (!f) throw new NotFoundException("Formulaire introuvable.");
    await this.prisma.customForm.delete({ where: { id } }); return { deleted: true };
  }
  async updateResponse(id: string, rid: string, dto: { status?: string; note?: string }) {
    const r = await this.prisma.formResponse.findFirst({ where: { id: rid, formId: id } }); if (!r) throw new NotFoundException("Réponse introuvable.");
    await this.prisma.formResponse.update({ where: { id: rid }, data: { ...(dto.status ? { status: dto.status } : {}), ...(dto.note !== undefined ? { note: dto.note.trim() } : {}) } }); return { saved: true };
  }
  async removeResponse(id: string, rid: string) {
    const r = await this.prisma.formResponse.findFirst({ where: { id: rid, formId: id } }); if (!r) throw new NotFoundException("Réponse introuvable.");
    await this.prisma.formResponse.delete({ where: { id: rid } }); return { deleted: true };
  }

  // ───── Public
  private async bySlug(slug: string) {
    const f = await this.prisma.customForm.findUnique({ where: { slug } }); if (!f) throw new NotFoundException("Ce formulaire n'existe pas.");
    return { f, c: this.cfg(f) };
  }
  private async closedReason(formId: string, c: FormConfig) {
    if (!c.open) return "Les inscriptions ne sont pas ouvertes pour le moment.";
    if (c.closeDate && c.closeDate < new Date().toISOString().slice(0, 10)) return "Les inscriptions sont terminées.";
    if (c.maxResponses > 0 && (await this.prisma.formResponse.count({ where: { formId, status: { not: "CANCELLED" } } })) >= c.maxResponses) return "C'est complet : il n'y a plus de place.";
    return "";
  }
  async publicForm(slug: string) { const { f, c } = await this.bySlug(slug); return { config: c, closed: await this.closedReason(f.id, c) }; }

  async submit(slug: string, raw: unknown) {
    const { f, c } = await this.bySlug(slug);
    const closed = await this.closedReason(f.id, c); if (closed) throw new ForbiddenException(closed);
    if ((await this.prisma.formResponse.count({ where: { formId: f.id } })) >= MAX_RESPONSES) throw new ConflictException("Ce formulaire est plein.");
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
    if (str(o.website, 50)) return { ref: "ABC123", total: 0, lines: [] };
    const k = (o.contact ?? {}) as Record<string, unknown>;
    const contact = { firstName: str(k.firstName, 60), lastName: str(k.lastName, 60), email: str(k.email, 120).toLowerCase(), phone: str(k.phone, 20), address: c.askAddress ? str(k.address, 200) : "" };
    if (!contact.firstName || !contact.lastName) throw new BadRequestException("Écris le prénom et le nom de la personne à contacter.");
    if (!EMAIL.test(contact.email)) throw new BadRequestException("L'adresse e-mail n'a pas l'air correcte.");
    if (!PHONE.test(contact.phone)) throw new BadRequestException("Le numéro de téléphone n'a pas l'air correct.");
    const consent = (o.consent ?? {}) as Record<string, unknown>;
    if (consent.policy !== true || (c.rules && consent.rules !== true)) throw new BadRequestException("Il faut cocher les cases obligatoires.");
    const g: Record<string, string> = {}; for (const q of c.globalFields) { const a = answer(q, (o.answers ?? {})[q.id], ""); if (a) g[q.id] = a; }
    const list = c.participants ? (Array.isArray(o.people) ? o.people : []) : [Array.isArray(o.people) && o.people[0] ? o.people[0] : {}];
    if (!list.length) throw new BadRequestException("Ajoute au moins une personne.");
    if (list.length > c.maxParticipants) throw new BadRequestException(`Pas plus de ${c.maxParticipants} personnes par inscription.`);
    const today = new Date().toISOString().slice(0, 10);
    const people = list.map((m: any, i: number) => {
      const who = c.participants ? `Personne ${i + 1} : ` : "";
      const firstName = c.participants ? str(m?.firstName, 60) : contact.firstName, lastName = c.participants ? str(m?.lastName, 60) : contact.lastName;
      if (!firstName || !lastName) throw new BadRequestException(`${who}écris le prénom et le nom.`);
      let birthDate = ""; if (c.askBirth) { birthDate = str(m?.birthDate, 10); if (!validDate(birthDate) || birthDate > today || birthDate < "1900-01-01") throw new BadRequestException(`${who}la date de naissance n'est pas correcte.`); }
      let formulaId = "", variantId = ""; let slots: string[] = [];
      if (c.formulas.length) {
        const fo = c.formulas.find((x) => x.id === str(m?.formulaId, 24)); if (!fo) throw new BadRequestException(`${who}choisis une formule.`);
        const v = fo.variants.find((x) => x.id === str(m?.variantId, 24)); if (!v) throw new BadRequestException(`${who}choisis une option.`);
        slots = [...new Set((Array.isArray(m?.slots) ? m.slots : []).map((s: unknown) => str(s, 24)))] as string[];
        if (slots.some((s) => !fo.slots.some((x) => x.id === s))) throw new BadRequestException(`${who}créneau inconnu.`);
        if (slots.length !== v.count) throw new BadRequestException(`${who}choisis ${v.count} créneau${v.count > 1 ? "x" : ""}.`);
        formulaId = fo.id; variantId = v.id;
      }
      const answers: Record<string, string> = {}; for (const q of c.personFields) { const a = answer(q, (m?.answers ?? {})[q.id], who); if (a) answers[q.id] = a; }
      return { firstName, lastName, birthDate, formulaId, variantId, slots, answers };
    });
    const lines: Line[] = c.formulas.length ? priceLines({ discounts: c.discounts, formulas: c.formulas } as any, people) : [];
    const total = totalOf(lines);
    const pay = str(o.payment, 60);
    const data = { contact, people, lines, answers: g, payment: c.payments.includes(pay) ? pay : "", message: str(o.message, 500), consent: { image: consent.image === true } };
    const row = await this.prisma.formResponse.create({ data: { formId: f.id, total, data: data as object } });
    return { ref: refOf(row.id), total, lines, thanks: c.thanks };
  }
}
