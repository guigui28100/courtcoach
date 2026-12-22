import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { ageAt, catOf, CLASS_IDS, cleanConfig, DEFAULT_CONFIG, eligible, InscConfig, Line, MAX_MEMBERS, priceLines, totalOf } from "./config";

const MAX_STORED = 3000;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/[ \t]+/g, " ").slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[0-9 +().-]{6,20}$/;
const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

// Inscriptions des adhérents (formulaire public) : le prix est TOUJOURS recalculé ici, jamais pris du site.
@Injectable()
export class InscriptionsService {
  constructor(private readonly prisma: PrismaService) {}

  async config(): Promise<InscConfig> {
    const row = await this.prisma.clubSetting.findUnique({ where: { key: "inscriptionConfig" } });
    if (!row) return DEFAULT_CONFIG;
    const cfg = cleanConfig(row.value);
    // Une configuration enregistrée avec les TOUTES PREMIÈRES formules (sans rubriques, prix à 0) est remplacée par celles du club ; le reste (ouverture, textes, règlements, questions) est gardé
    if (!cfg.formulas.some((f) => f.group)) return { ...cfg, formulas: DEFAULT_CONFIG.formulas, discounts: DEFAULT_CONFIG.discounts };
    return cfg;
  }
  async setConfig(raw: unknown) {
    const cfg = cleanConfig(raw);
    await this.prisma.clubSetting.upsert({ where: { key: "inscriptionConfig" }, update: { value: cfg as object }, create: { key: "inscriptionConfig", value: cfg as object } });
    return cfg;
  }
  // Ce que voit le public : la configuration (aucune inscription)
  async publicConfig() { return this.config(); }

  async submit(raw: unknown) {
    const cfg = await this.config();
    if (!cfg.open) throw new ForbiddenException("Les inscriptions sont fermées pour le moment.");
    if ((await this.prisma.registration.count()) >= MAX_STORED) throw new ConflictException("Les inscriptions sont momentanément fermées : contacte le club.");
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
    if (str(o.website, 50)) return { id: "ok", ref: "ABC123", total: 0, lines: [] }; // champ-piège pour les robots : on fait semblant
    const consent = (o.consent ?? {}) as Record<string, unknown>;
    if (consent.rules !== true || consent.policy !== true) throw new BadRequestException("Il faut cocher les deux cases obligatoires (certification et informations).");
    const { contact, members, lines, total } = this.build(cfg, o, false);
    const pay = str(o.payment, 60);
    const data = { contact, members, lines, season: cfg.season, payment: cfg.payments.includes(pay) ? pay : "", message: str(o.message, 500), consent: { rules: true, policy: true, image: consent.image === true } };
    const row = await this.prisma.registration.create({ data: { total, data: data as object } });
    return { id: row.id, ref: refOf(row.id), total, lines };
  }


  // Vérifie les renseignements (responsable + personnes) et RECALCULE les prix : jamais pris du site. `lenient` = correction par le coach (pas de contrôle d'âge ni de classe).
  private build(cfg: InscConfig, o: Record<string, any>, lenient: boolean) {
    const c = (o.contact ?? {}) as Record<string, unknown>;
    const contact = { firstName: str(c.firstName, 60), lastName: str(c.lastName, 60), email: str(c.email, 120).toLowerCase(), phone: str(c.phone, 20), address: str(c.address, 160), postalCode: str(c.postalCode, 10), city: str(c.city, 60) };
    if (!contact.firstName || !contact.lastName) throw new BadRequestException("Écris le prénom et le nom de la personne à contacter.");
    if (!contact.address || !contact.postalCode || !contact.city) throw new BadRequestException("Écris l'adresse postale complète (rue, code postal et ville).");
    if (!EMAIL.test(contact.email)) throw new BadRequestException("L'adresse e-mail n'a pas l'air correcte.");
    if (!PHONE.test(contact.phone)) throw new BadRequestException("Le numéro de téléphone n'a pas l'air correct.");
    const list = Array.isArray(o.members) ? o.members : [];
    if (!list.length) throw new BadRequestException("Ajoute au moins une personne à inscrire.");
    if (list.length > MAX_MEMBERS) throw new BadRequestException(`Pas plus de ${MAX_MEMBERS} personnes par inscription.`);
    const today = new Date().toISOString().slice(0, 10);
    const members = list.map((m: any, i: number) => {
      const n = i + 1; const f = cfg.formulas.find((x) => x.id === str(m?.formulaId, 24));
      if (!f) throw new BadRequestException(`Personne ${n} : choisis une formule.`);
      const v = f.variants.find((x) => x.id === str(m?.variantId, 24));
      if (!v) throw new BadRequestException(`Personne ${n} : choisis une option.`);
      const slots = [...new Set((Array.isArray(m?.slots) ? m.slots : []).map((s: unknown) => str(s, 24)))] as string[];
      if (slots.some((s) => !f.slots.some((x) => x.id === s))) throw new BadRequestException(`Personne ${n} : créneau inconnu.`);
      if (slots.length !== v.count) throw new BadRequestException(`Personne ${n} : choisis ${v.count} créneau${v.count > 1 ? "x" : ""}.`);
      const birthDate = str(m?.birthDate, 10);
      if (!validDate(birthDate) || birthDate > today || birthDate < "1900-01-01") throw new BadRequestException(`Personne ${n} : la date de naissance n'est pas correcte.`);
      const classe = str(m?.classe, 12); const cat = catOf(birthDate, cfg.refYear);
      if (!CLASS_IDS.includes(classe)) throw new BadRequestException(`Personne ${n} : choisis la classe ou la situation.`);
      // Le serveur vérifie aussi ce que le site propose : âge (à un an près, pour les anniversaires de l'année) et classe
      if (!lenient && !eligible({ ...f, ageMin: Math.max(0, f.ageMin - 1), ageMax: f.ageMax + 1 }, ageAt(birthDate), classe, cat)) throw new BadRequestException(`Personne ${n} : la formule « ${f.name} » n'est pas ouverte à ce profil (âge ou classe).`);
      const firstName = str(m?.firstName, 60), lastName = str(m?.lastName, 60);
      if (!firstName || !lastName) throw new BadRequestException(`Personne ${n} : écris le prénom et le nom.`);
      const answers: Record<string, string> = {};
      for (const q of cfg.questions) { const a = str(m?.answers?.[q.id], 300); if (q.required && !a) throw new BadRequestException(`Personne ${n} : réponds à « ${q.label} ».`); if (a) answers[q.id] = a; }
      return { firstName, lastName, birthDate, classe, cat, sex: ["F", "M", ""].includes(str(m?.sex, 1)) ? str(m?.sex, 1) : "", isNew: m?.isNew === true, licence: str(m?.licence, 20), ranking: str(m?.ranking, 20), health: m?.health === true, formulaId: f.id, variantId: v.id, slots, answers };
    });
    const lines: Line[] = priceLines(cfg, members);
    return { contact, members, lines, total: totalOf(lines) };
  }

  // Le coach corrige un dossier (coordonnées, personnes, formules) : les prix sont recalculés
  async correct(id: string, raw: unknown) {
    const r = await this.prisma.registration.findUnique({ where: { id } }); if (!r) throw new NotFoundException("Inscription introuvable.");
    const cfg = await this.config(); const old = r.data as Record<string, any>;
    const { contact, members, lines, total } = this.build(cfg, (raw && typeof raw === "object" ? raw : {}) as Record<string, any>, true);
    await this.prisma.registration.update({ where: { id }, data: { total, data: { ...old, contact, members, lines } as object } });
    return { saved: true, total, lines };
  }

  // Côté coach
  async admin() {
    const rows = await this.prisma.registration.findMany({ orderBy: { createdAt: "desc" }, take: MAX_STORED });
    return { config: await this.config(), registrations: rows.map((r) => ({ id: r.id, ref: refOf(r.id), createdAt: r.createdAt, status: r.status, note: r.note, total: r.total, data: r.data })) };
  }
  async update(id: string, dto: { status?: string; note?: string }) {
    const r = await this.prisma.registration.findUnique({ where: { id } }); if (!r) throw new NotFoundException("Inscription introuvable.");
    await this.prisma.registration.update({ where: { id }, data: { ...(dto.status ? { status: dto.status } : {}), ...(dto.note !== undefined ? { note: dto.note.trim() } : {}) } });
    return { saved: true };
  }
  async remove(id: string) {
    const r = await this.prisma.registration.findUnique({ where: { id } }); if (!r) throw new NotFoundException("Inscription introuvable.");
    await this.prisma.registration.delete({ where: { id } }); return { deleted: true };
  }
}
export const refOf = (id: string) => id.slice(-6).toUpperCase();
