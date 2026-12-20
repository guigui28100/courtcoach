// Lecture du fichier Excel (.xlsx) des inscriptions d'un stage, entièrement dans le navigateur (rien n'est envoyé).
export type DayPart = "J" | "PM";
export type StagePerson = {
  id: string; type: "child" | "adult"; nom: string; pre: string; age: number | null; niv: string; cl: string; tel: string;
  prix: number | null; slot: string; days: Record<string, DayPart>; extra?: boolean;
};
export type StageImport = { people: StagePerson[]; days: string[]; title: string };

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unzip(buf: ArrayBuffer, want: string[]): Promise<Record<string, string>> {
  const u = new Uint8Array(buf), dv = new DataView(buf); let e = u.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Ce fichier n'est pas un fichier Excel (.xlsx).");
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out: Record<string, string> = {};
  const td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(u.subarray(p + 46, p + 46 + nl));
    if (want.includes(name)) {
      const ln = dv.getUint16(off + 26, true), le = dv.getUint16(off + 28, true), start = off + 30 + ln + le;
      const raw = u.subarray(start, start + csize);
      out[name] = td.decode(method === 0 ? raw : await inflate(raw));
    }
    p += 46 + nl + el + cl;
  }
  return out;
}
const colIx = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
function readSheet(files: Record<string, string>): string[][] {
  const dp = new DOMParser();
  const shared: string[] = [];
  if (files["xl/sharedStrings.xml"]) {
    const d = dp.parseFromString(files["xl/sharedStrings.xml"], "application/xml");
    d.querySelectorAll("si").forEach((si) => { shared.push(Array.from(si.querySelectorAll("t")).map((t) => t.textContent || "").join("")); });
  }
  const sh = dp.parseFromString(files["xl/worksheets/sheet1.xml"], "application/xml");
  const rows: string[][] = [];
  sh.querySelectorAll("row").forEach((r) => {
    const row: string[] = [];
    r.querySelectorAll("c").forEach((c) => {
      const t = c.getAttribute("t"), v = c.querySelector("v")?.textContent ?? "";
      let val = v;
      if (t === "s") val = shared[Number(v)] ?? "";
      else if (t === "inlineStr") val = Array.from(c.querySelectorAll("t")).map((x) => x.textContent || "").join("");
      row[colIx(c.getAttribute("r") || "A1")] = val;
    });
    rows.push(row);
  });
  return rows;
}
const MONTHS = ["janvier", "février", "fevrier", "mars", "avril", "mai", "juin", "juillet", "août", "aout", "septembre", "octobre", "novembre", "décembre", "decembre"];
const monthNo = (m: string) => { const i = MONTHS.indexOf(m.toLowerCase()); return i < 0 ? 0 : [1, 2, 2, 3, 4, 5, 6, 7, 8, 8, 9, 10, 11, 12, 12][i]; };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const cap = (s: string) => s.split(/\s+/).map((t) => t.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join("-")).join(" ");
const hLabel = (h: string, m?: string) => `${Number(h)} h${m ? " " + m : ""}`;
const excelDate = (v: string): Date | null => {
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  if (/^\d+(\.\d+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 86400000);
  return null;
};

export async function parseStageXlsx(buf: ArrayBuffer): Promise<StageImport> {
  const files = await unzip(buf, ["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"]);
  if (!files["xl/worksheets/sheet1.xml"]) throw new Error("Aucune feuille trouvée dans ce fichier.");
  const rows = readSheet(files); const H = rows[0] || []; const ix: Record<string, number> = {}; H.forEach((h, i) => { ix[(h || "").trim()] = i; });
  const need = ["Statut", "Nom", "Prénom", "Formule"]; for (const k of need) if (!(k in ix)) throw new Error(`Colonne « ${k} » introuvable : est-ce bien le fichier des inscriptions ?`);
  const g = (r: string[], k: string) => (ix[k] === undefined ? "" : (r[ix[k]] || "").toString().trim());
  const all = new Set<string>(); const byKey = new Map<string, StagePerson & { _bd: string }>();
  let year = new Date().getFullYear(); let title = "Stage";
  // 1re lecture : tous les jours du stage (période écrite dans une description, sinon dates citées dans les formules)
  { const R = new Set<string>(), E = new Set<string>();
    for (const r of rows.slice(1)) {
      if (!r || !g(r, "Statut").toLowerCase().startsWith("valid") || !g(r, "Nom")) continue;
      const reg0 = excelDate(g(r, "Date inscription")); if (reg0) year = reg0.getFullYear();
      const rg = g(r, "Description formule").match(/du\s+\p{L}+\s+(\d{1,2})\s+au\s+\p{L}+\s+(\d{1,2})\s+(\p{L}+)/u);
      if (rg) { const mo = monthNo(rg[3]); if (mo) for (let d = +rg[1]; d <= +rg[2]; d++) R.add(iso(year, mo, d)); }
      for (const m of (g(r, "Formule").split("(").pop() || "").matchAll(/(\d{1,2})\/(\d{1,2})/g)) E.add(iso(year, +m[2], +m[1]));
    }
    const U = R.size ? R : E; U.forEach((d) => all.add(d)); }
  for (const r of rows.slice(1)) {
    if (!r || g(r, "Statut").toLowerCase().startsWith("valid") === false) continue;
    const nom = g(r, "Nom"), pre = g(r, "Prénom"); if (!nom) continue;
    const f = g(r, "Formule"), desc = g(r, "Description formule");
    const reg = excelDate(g(r, "Date inscription")); if (reg) year = reg.getFullYear();
    const type: "child" | "adult" = g(r, "Type de joueur").toLowerCase() === "adult" ? "adult" : "child";
    // jours : « du lundi 21 au mercredi 23 décembre »
    const rangeDays: string[] = Array.from(all).sort();
    const tail = f.split("(").pop() || "";
    const days: Record<string, DayPart> = {}; const half = /demi-journ/i.test(tail);
    if (/semaine/i.test(tail)) rangeDays.forEach((d) => { days[d] = "J"; });
    else for (const m of tail.matchAll(/(\d{1,2})\/(\d{1,2})/g)) { const d = iso(year, +m[2], +m[1]); days[d] = half ? "PM" : "J"; }
    Object.keys(days).forEach((d) => all.add(d));
    if (/stage/i.test(f)) title = f.replace(/\s*\(.*$/, "").replace(/\b(ADULTES|ENFANTS|JEUNES)\b/i, "").trim() || title;
    const sl = desc.match(/(\d{1,2})h(\d{2})?\s*\/\s*(\d{1,2})h(\d{2})?/);
    const slot = sl ? `${hLabel(sl[1], sl[2])} – ${hLabel(sl[3], sl[4])}` : "";
    const key = `${nom.toLowerCase()}|${pre.toLowerCase()}`;
    const prix = Number(g(r, "Prix final").replace(",", ".")) || 0;
    const p = byKey.get(key) || { id: "p" + byKey.size, type, nom: nom.toUpperCase(), pre: cap(pre), age: null, niv: g(r, "Niveau (couleur)"), cl: g(r, "Classement"), tel: g(r, "Téléphone"), prix: 0, slot, days: {}, _bd: g(r, "Date de naissance") };
    for (const [d, v] of Object.entries(days)) if (p.days[d] !== "J") p.days[d] = v;
    p.prix = (p.prix || 0) + prix; if (!p.slot && slot) p.slot = slot; byKey.set(key, p);
  }
  const days = Array.from(all).sort();
  const ref = days.length ? new Date(days[0] + "T12:00:00") : new Date();
  const people = Array.from(byKey.values()).map(({ _bd, ...p }) => {
    const bd = excelDate(_bd); let age: number | null = null;
    if (bd) { age = ref.getFullYear() - bd.getFullYear(); if (ref.getMonth() < bd.getMonth() || (ref.getMonth() === bd.getMonth() && ref.getDate() < bd.getDate())) age--; }
    return { ...p, age: p.type === "child" ? age : null };
  });
  return { people, days, title };
}
