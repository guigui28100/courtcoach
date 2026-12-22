// Inscriptions des adhérents : formules, tarifs, remises famille. Fichier SANS dépendance : copié tel quel dans apps/web/src/inscription.ts (garder les deux identiques).
export interface Variant { id: string; label: string; price: number; count: number } // count = nombre de créneaux à choisir (0 = aucun)
export interface Slot { id: string; label: string }
export interface Formula { id: string; name: string; desc: string; ageMin: number; ageMax: number; classes?: string[]; cats?: string[]; variants: Variant[]; slots: Slot[]; slotsHelp: string }
export interface Question { id: string; label: string; required: boolean }
export interface InscConfig { open: boolean; season: string; refYear: number; intro: string; rules: string; policy: string; discounts: number[]; payments: string[]; questions: Question[]; formulas: Formula[]; contactEmail: string }
export interface Line { formulaId: string; variantId: string; base: number; percent: number; final: number }

export const MAX_MEMBERS = 8;
// Classe ou situation de la personne (sert à n'ouvrir que les formules auxquelles elle a droit)
export const CLASSES: { id: string; label: string; group: string }[] = [
  { id: "mat", label: "Maternelle", group: "Enfant ou jeune scolarisé" },
  ...["cp", "ce1", "ce2", "cm1", "cm2"].map((id) => ({ id, label: id.toUpperCase(), group: "Enfant ou jeune scolarisé" })),
  ...[["6e", "6e"], ["5e", "5e"], ["4e", "4e"], ["3e", "3e"], ["2nde", "Seconde"], ["1ere", "Première"], ["term", "Terminale"]].map(([id, label]) => ({ id, label, group: "Enfant ou jeune scolarisé" })),
  { id: "etu", label: "Étudiant(e)", group: "Autre situation" },
  { id: "adulte", label: "Adulte (travail, retraite…)", group: "Autre situation" },
];
export const CLASS_IDS = CLASSES.map((c) => c.id);
export const classLabel = (id: string) => CLASSES.find((c) => c.id === id)?.label ?? id;
export const PRIMARY = ["cp", "ce1", "ce2", "cm1", "cm2"], COLLEGE_LYCEE = ["6e", "5e", "4e", "3e", "2nde", "1ere", "term"];
// Catégories sportives du tennis (âge sportif = année de fin de saison moins année de naissance)
export const CATS: { id: string; label: string; min: number; max: number }[] = [
  { id: "u8", label: "7 ans et moins", min: 0, max: 7 },
  { id: "8-10", label: "8/10 ans", min: 8, max: 10 },
  { id: "11-12", label: "11/12 ans", min: 11, max: 12 },
  { id: "13-14", label: "13/14 ans", min: 13, max: 14 },
  { id: "15-16", label: "15/16 ans", min: 15, max: 16 },
  { id: "17-18", label: "17/18 ans", min: 17, max: 18 },
  { id: "19+", label: "19 ans et plus (adultes)", min: 19, max: 200 },
];
export const CAT_IDS = CATS.map((c) => c.id);
export const catLabel = (id: string) => CATS.find((c) => c.id === id)?.label ?? id;
// Année de fin de la saison en cours : de septembre à décembre c'est l'année suivante (saison 2026 / 2027 = 2027)
export const defaultRefYear = (d = new Date()) => d.getFullYear() + (d.getMonth() >= 8 ? 1 : 0);
export const sportAge = (birth: string, refYear: number) => refYear - Number(birth.slice(0, 4));
export const catOf = (birth: string, refYear: number) => { const a = sportAge(birth, refYear); return CATS.find((c) => a >= c.min && a <= c.max)?.id ?? "19+"; };
// Une formule est ouverte à une personne si son âge est dans la tranche, ET (si la formule les limite) sa classe et sa catégorie sportive en font partie
export function eligible(f: Formula, age: number | null, classe: string, cat = ""): boolean {
  if (age !== null && (age < f.ageMin || age > f.ageMax)) return false;
  if (f.classes?.length && !f.classes.includes(classe)) return false;
  if (f.cats?.length && !f.cats.includes(cat)) return false;
  return true;
}
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const mk = (id: string, name: string, desc: string, ageMin: number, ageMax: number, variants: [string, number][], slots: [string, string][], slotsHelp = "", classes?: string[], cats?: string[]) =>
  ({ id, name, desc, ageMin, ageMax, ...(classes ? { classes } : {}), ...(cats ? { cats } : {}), variants: variants.map(([label, count], i) => ({ id: `v${i + 1}`, label, price: 0, count })), slots: slots.map(([i, label]) => ({ id: i, label })), slotsHelp }) as Formula;

// Formules de départ (décrites par le coach) : les PRIX sont à écrire par le coach, rien n'est inventé.
export const DEFAULT_CONFIG: InscConfig = {
  open: false,
  season: "Saison 2026 / 2027",
  refYear: 2027,
  intro: "Bienvenue au Tennis Club Houdan ! Choisis la formule de chaque personne de la famille. La 2e personne inscrite bénéficie de 15 % de réduction, la 3e et les suivantes de 20 %.",
  rules: "",
  policy: "Les informations demandées servent uniquement à gérer ton adhésion et à placer les joueurs dans les cours. Elles sont gardées par le club, ne sont données à personne d'autre et sont effacées au bout de 18 mois. Pour les corriger ou les faire effacer, écris au club.",
  discounts: [0, 15, 20],
  payments: ["Chèque", "Espèces", "Virement", "Chèques vacances / Pass'Sport", "À voir avec le club"],
  questions: [],
  contactEmail: "tennisclubhoudan@gmail.com",
  formulas: [
    mk("loisir", "Adhésion loisir adulte (sans cours)", "Pour jouer librement sur les courts, sans cours collectif.", 18, 120, [["Adhésion annuelle", 0]], [], "", ["adulte"]),
    mk("jeune", "Cotisation jeune de moins de 18 ans (sans cours)", "Pour jouer librement sur les courts, sans cours collectif.", 0, 17, [["Adhésion annuelle", 0]], []),
    mk("etu", "Cotisation étudiant (sans cours)", "Tarif étudiant, sans cours collectif.", 16, 35, [["Adhésion annuelle", 0]], [], "", ["etu"]),
    mk("baby", "Baby tennis · 2 à 4 ans", "Découverte du tennis par le jeu, séances d'1 heure.", 2, 4, [["1 séance d'1 h par semaine", 1], ["2 séances d'1 h par semaine", 2]], [["mer", "Mercredi"], ["sam", "Samedi"]], "Choisis le jour du cours."),
    mk("ecole1", "Nouvelle école de tennis · CP au CM2", "Cours collectifs du mercredi matin et / ou du samedi matin.", 5, 12, [["1 cours par semaine", 1], ["2 cours par semaine", 2]], [["mer", "Mercredi matin"], ["sam", "Samedi matin"]], "Choisis le jour du cours.", PRIMARY),
    mk("ecole2", "École de tennis · 6e à la terminale", "Cours collectif le mercredi, à partir de 13 h jusqu'à 19 h (horaire précis selon le groupe).", 10, 19, [["1 cours par semaine", 1]], [["mer", "Mercredi après-midi (13 h – 19 h)"]], "", COLLEGE_LYCEE),
    mk("compet", "Cours compétition jeunes · 5 à 17 ans", "1, 2 ou 3 entraînements par semaine, du lundi au vendredi. Entraînement physique obligatoire en plus.", 5, 18, [["1 fois par semaine", 1], ["2 fois par semaine", 2], ["3 fois par semaine", 3]], [...DAYS.map((d, i) => [`j${i + 1}`, i === 2 ? `${d} (horaire à préciser)` : `${d} 17 h 30 – 19 h`] as [string, string])], "Choisis les jours d'entraînement.", undefined, ["u8", "8-10", "11-12", "13-14", "15-16", "17-18"]),
    mk("adulte", "Cours adultes", "1 h 30 de cours, 1 ou 2 fois par semaine, le soir du lundi au vendredi.", 18, 120, [["1 cours d'1 h 30 par semaine", 1], ["2 cours d'1 h 30 par semaine", 2]], [...DAYS.flatMap((d, i) => [[`d${i + 1}a`, `${d} 19 h – 20 h 30`], [`d${i + 1}b`, `${d} 20 h 30 – 22 h`]] as [string, string][])], "Choisis tes créneaux.", ["adulte", "etu"]),
  ],
};

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "x";
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/[ \t]+/g, " ").slice(0, max) : "");
const num = (v: unknown, min: number, max: number, def = 0) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };


// Nettoie une liste de formules (utilisée par les inscriptions et par les formulaires libres)
export function cleanFormulas(raw: unknown): Formula[] {
  const o = { formulas: raw };
  const seen = new Set<string>(); const uid = (v: unknown, fb: string) => { let id = slug(str(v, 24)) || fb; while (seen.has(id)) id += "x"; seen.add(id); return id.slice(0, 24); };
  return (Array.isArray(o.formulas) ? o.formulas : []).slice(0, 20).map((f: any, i: number) => {
    const vs = new Set<string>(), ss = new Set<string>();
    const variants = (Array.isArray(f?.variants) ? f.variants : []).slice(0, 8).map((v: any, j: number) => { let id = slug(str(v?.id, 24)) || `v${j + 1}`; while (vs.has(id)) id += "x"; vs.add(id); return { id, label: str(v?.label, 80) || `Option ${j + 1}`, price: num(v?.price, 0, 5000), count: num(v?.count, 0, 5) }; });
    const slots = (Array.isArray(f?.slots) ? f.slots : []).slice(0, 40).map((s: any, j: number) => { let id = slug(str(s?.id, 24)) || `c${j + 1}`; while (ss.has(id)) id += "x"; ss.add(id); return { id, label: str(s?.label, 80) || `Créneau ${j + 1}` }; });
    const ageMin = num(f?.ageMin, 0, 120), ageMax = num(f?.ageMax, 0, 120, 120);
    return { id: uid(f?.id, `f${i + 1}`), name: str(f?.name, 80) || `Formule ${i + 1}`, desc: str(f?.desc, 300), ageMin: Math.min(ageMin, ageMax), ageMax: Math.max(ageMin, ageMax), classes: [...new Set((Array.isArray(f?.classes) ? f.classes : []).map((c: unknown) => str(c, 12)).filter((c: string) => CLASS_IDS.includes(c)))] as string[], cats: [...new Set((Array.isArray(f?.cats) ? f.cats : []).map((c: unknown) => str(c, 8)).filter((c: string) => CAT_IDS.includes(c)))] as string[], variants: variants.length ? variants : [{ id: "v1", label: "Adhésion", price: 0, count: 0 }], slots, slotsHelp: str(f?.slotsHelp, 120) };
  });
}

// Nettoie une configuration reçue du site (rien n'est gardé tel quel)
export function cleanConfig(raw: unknown): InscConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const formulas = cleanFormulas(o.formulas);
  const d = (Array.isArray(o.discounts) ? o.discounts : [0, 15, 20]).slice(0, 3).map((x: unknown) => num(x, 0, 100));
  while (d.length < 3) d.push(d[d.length - 1] ?? 0); d[0] = 0;
  const qs = new Set<string>();
  return {
    open: o.open === true, season: str(o.season, 60) || "Saison", refYear: num(o.refYear, 2000, 2100, defaultRefYear()), intro: str(o.intro, 1200), rules: str(o.rules, 3000), policy: str(o.policy, 1500) || DEFAULT_CONFIG.policy,
    discounts: d, payments: (Array.isArray(o.payments) ? o.payments : []).slice(0, 8).map((p: unknown) => str(p, 60)).filter(Boolean),
    questions: (Array.isArray(o.questions) ? o.questions : []).slice(0, 8).map((q: any, i: number) => { let id = slug(str(q?.id, 24)) || `q${i + 1}`; while (qs.has(id)) id += "x"; qs.add(id); return { id, label: str(q?.label, 120), required: q?.required === true }; }).filter((q: Question) => q.label),
    formulas: formulas.length ? formulas : DEFAULT_CONFIG.formulas, contactEmail: str(o.contactEmail, 120),
  };
}

// Panier : la personne dont la formule coûte le plus cher paie plein tarif, la 2e a la 1re réduction, la 3e et les suivantes la 2e réduction
export function priceLines(cfg: InscConfig, picks: { formulaId: string; variantId: string }[]): Line[] {
  const base = picks.map((p) => cfg.formulas.find((f) => f.id === p.formulaId)?.variants.find((v) => v.id === p.variantId)?.price ?? 0);
  const order = base.map((b, i) => i).sort((a, b) => base[b] - base[a] || a - b);
  const percent = new Array<number>(picks.length).fill(0);
  order.forEach((idx, rank) => { percent[idx] = rank === 0 ? 0 : rank === 1 ? cfg.discounts[1] : cfg.discounts[2]; });
  return picks.map((p, i) => ({ formulaId: p.formulaId, variantId: p.variantId, base: base[i], percent: percent[i], final: Math.round(base[i] * (100 - percent[i])) / 100 }));
}
export const totalOf = (lines: Line[]) => Math.round(lines.reduce((t, l) => t + l.final, 0) * 100) / 100;
export const euro = (n: number) => `${(Math.round(n * 100) / 100).toLocaleString("fr-FR")} €`;
export const ageAt = (birth: string, ref = new Date()) => { const b = new Date(birth + "T12:00:00"); let a = ref.getFullYear() - b.getFullYear(); if (ref.getMonth() < b.getMonth() || (ref.getMonth() === b.getMonth() && ref.getDate() < b.getDate())) a--; return a; };

// ───── Formulaires libres (stages, animations…) : le coach décide de tout
export type FieldType = "text" | "longtext" | "number" | "date" | "select" | "multi" | "yesno" | "info";
export const FIELD_TYPES: FieldType[] = ["text", "longtext", "number", "date", "select", "multi", "yesno", "info"];
export interface FField { id: string; label: string; type: FieldType; required: boolean; options: string[]; help: string }
export interface FormConfig {
  open: boolean; title: string; intro: string; closeDate: string; maxResponses: number; thanks: string;
  participants: boolean; maxParticipants: number; askBirth: boolean; askAddress: boolean;
  formulasTitle: string; formulas: Formula[]; discounts: number[];
  personFields: FField[]; globalFields: FField[]; payments: string[]; rules: string; policy: string; imageConsent: boolean; contactEmail: string;
}
export const FORM_TEMPLATES = ["vierge", "stage", "animation"] as const;
const DAYS5 = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"].map((d, i) => ({ id: `j${i + 1}`, label: d }));
const f = (id: string, label: string, type: FieldType, required = false, options: string[] = [], help = ""): FField => ({ id, label, type, required, options, help });
export function formTemplate(kind: string, title: string): FormConfig {
  const base: FormConfig = { open: false, title, intro: "", closeDate: "", maxResponses: 0, thanks: "Merci ! Le club te recontactera pour confirmer ton inscription.", participants: true, maxParticipants: 6, askBirth: true, askAddress: false, formulasTitle: "Quelle formule ?", formulas: [], discounts: [0, 0, 0], personFields: [], globalFields: [], payments: ["Chèque", "Espèces", "Virement", "À voir avec le club"], rules: "", policy: DEFAULT_CONFIG.policy, imageConsent: true, contactEmail: DEFAULT_CONFIG.contactEmail };
  if (kind === "stage") return { ...base, intro: "Inscris ton enfant (ou toi) au stage. Choisis la formule puis les jours.", personFields: [f("niveau", "Niveau ou classement", "text"), f("taille", "Taille de vêtement", "select", false, ["6 ans", "8 ans", "10 ans", "12 ans", "14 ans", "S", "M", "L"]), f("remarques", "Allergies, remarques utiles", "longtext")], formulas: [
    { id: "semaine", name: "Stage de la semaine", desc: "Tous les jours du stage.", ageMin: 0, ageMax: 120, variants: [{ id: "v1", label: "Semaine complète", price: 0, count: 0 }], slots: [], slotsHelp: "" },
    { id: "jour", name: "À la journée", desc: "Tu choisis tes journées.", ageMin: 0, ageMax: 120, variants: [1, 2, 3, 4].map((n) => ({ id: `v${n}`, label: `${n} journée${n > 1 ? "s" : ""}`, price: 0, count: n })), slots: DAYS5, slotsHelp: "Choisis les journées" }] };
  if (kind === "animation") return { ...base, askBirth: false, intro: "Inscris-toi à l'animation du club.", personFields: [f("remarques", "Une remarque ?", "longtext")], payments: [], formulas: [{ id: "participation", name: "Participation", desc: "", ageMin: 0, ageMax: 120, variants: [{ id: "v1", label: "Adulte", price: 0, count: 0 }, { id: "v2", label: "Enfant", price: 0, count: 0 }], slots: [], slotsHelp: "" }] };
  return { ...base, formulas: [] };
}
const cleanField = (x: any, i: number, used: Set<string>): FField | null => {
  const type: FieldType = FIELD_TYPES.includes(x?.type) ? x.type : "text"; const label = str(x?.label, 160); if (!label) return null;
  let id = slug(str(x?.id, 24)) || `q${i + 1}`; while (used.has(id)) id += "x"; used.add(id);
  const options = type === "select" || type === "multi" ? [...new Set((Array.isArray(x?.options) ? x.options : []).slice(0, 30).map((o: unknown) => str(o, 80)).filter(Boolean))] as string[] : [];
  return { id, label, type, required: type !== "info" && x?.required === true, options, help: str(x?.help, 200) };
};
export function cleanForm(raw: unknown): FormConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const fields = (v: unknown, max: number) => { const used = new Set<string>(); return (Array.isArray(v) ? v : []).slice(0, max).map((x, i) => cleanField(x, i, used)).filter(Boolean) as FField[]; };
  const d = (Array.isArray(o.discounts) ? o.discounts : [0, 0, 0]).slice(0, 3).map((x: unknown) => num(x, 0, 100)); while (d.length < 3) d.push(d[d.length - 1] ?? 0); d[0] = 0;
  const closeDate = /^\d{4}-\d{2}-\d{2}$/.test(str(o.closeDate, 10)) ? str(o.closeDate, 10) : "";
  return {
    open: o.open === true, title: str(o.title, 100) || "Formulaire", intro: str(o.intro, 1500), closeDate, maxResponses: num(o.maxResponses, 0, 5000), thanks: str(o.thanks, 600) || "Merci !",
    participants: o.participants !== false, maxParticipants: num(o.maxParticipants, 1, MAX_MEMBERS, 6), askBirth: o.askBirth === true, askAddress: o.askAddress === true,
    formulasTitle: str(o.formulasTitle, 80) || "Quelle formule ?", formulas: cleanFormulas(o.formulas).slice(0, 12), discounts: d,
    personFields: fields(o.personFields, 15), globalFields: fields(o.globalFields, 10), payments: (Array.isArray(o.payments) ? o.payments : []).slice(0, 8).map((p: unknown) => str(p, 60)).filter(Boolean),
    rules: str(o.rules, 3000), policy: str(o.policy, 1500) || DEFAULT_CONFIG.policy, imageConsent: o.imageConsent !== false, contactEmail: str(o.contactEmail, 120),
  };
}
