import { ReactNode, cloneElement, isValidElement, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { get, put } from "../api";
import { Radar } from "../components/Radar";
import { useFollowUp } from "../components/Suivi";
import { PrintHost } from "../components/ProgressionViews";
import { BackLink, ClubLogo, Empty } from "../components/ui";
import { HOLIDAYS_ZONE_C } from "../schoolDays";
import { AXES, EVAL_AXES, Goal, Player, STATUS, axisAverage, currentSeason, fmtAvg, fullName, goalApplies, inPeriod, matchStats, ageOf, statusAt, checkpointAt, TRIMESTER_MONTHS } from "../types";

// Fiche annuelle du joueur du Centre de compétition : un document A4 de 8 à 20 pages fabriqué avec ce qui est déjà saisi
// (bilan de départ, objectifs, bulletins, matchs). Réservé au coach et aux entraîneurs ; rien n'est envoyé ailleurs.
const W = 794, H = 1123;
const INK = "#1c2230", GOLD = "#8a5a1a", SAND = "#f6f3ee", LINE = "#d9d2c3";
const lines = (t?: string) => (t ?? "").split(/\n|;/).map((x) => x.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);

function Page({ n, total, player, season, title, sub, children }: { n: number; total: number; player: Player; season: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="fiche-page" style={{ width: W, height: H, boxSizing: "border-box", padding: "44px 52px 34px", background: "#fff", color: INK, position: "relative", overflow: "hidden", pageBreakAfter: "always", breakAfter: "page", fontFamily: "'DM Sans', sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, color: GOLD, fontSize: 11, letterSpacing: ".14em", textTransform: "uppercase", fontWeight: 700 }}><ClubLogo className="h-6 w-6" />Tennis Club Houdan · Centre de compétition jeunes</div>
      <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 34, fontWeight: 600, margin: "10px 0 2px", lineHeight: 1.1 }}>{title}</h2>
      {sub && <div style={{ color: "#655d4d", fontSize: 14 }}>{sub}</div>}
      <div style={{ display: "flex", gap: 18, margin: "12px 0 18px", paddingBottom: 10, borderBottom: `2px solid ${INK}`, fontSize: 13 }}><b>{fullName(player)}</b><span>Saison {season.replace("-", "–")}</span></div>
      <div style={{ height: H - 44 - 34 - 130 - 20, overflow: "hidden" }}>{children}</div>
      <div style={{ position: "absolute", left: 52, right: 52, bottom: 16, display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "#7a7260", borderTop: `1px solid ${LINE}`, paddingTop: 8 }}><span>Tennis Club Houdan • Fiche annuelle • Saison {season.replace("-", "–")}</span><span>{fullName(player)} &nbsp; {n} / {total}</span></div>
    </section>
  );
}

const Card = ({ label, color, children, min }: { label: string; color: string; children: ReactNode; min?: number }) => (
  <div style={{ border: `1px solid ${LINE}`, borderLeft: `5px solid ${color}`, borderRadius: 6, padding: "10px 14px", background: "#fff", minHeight: min, breakInside: "avoid" }}>
    <div style={{ fontSize: 11.5, letterSpacing: ".1em", textTransform: "uppercase", fontWeight: 800, color, marginBottom: 6 }}>{label}</div>
    {children}
  </div>
);
const Bul = ({ items, empty = "À renseigner avec le coach." }: { items: string[]; empty?: string }) => items.length ? <ul style={{ margin: 0, paddingLeft: 18, listStyleType: "disc", display: "grid", gap: 4, fontSize: 14, lineHeight: 1.35 }}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <div style={{ color: "#9a927f", fontSize: 13, fontStyle: "italic" }}>{empty}</div>;


// ----- Programmation semaine par semaine (une ligne par lundi) -----
const KINDS: [string, string, string, string][] = [ // clé, légende, fond, bord
  ["ent", "Entraînement / stage", "#fff1b8", "#d6a800"], ["tmc", "Tournoi jeunes (TMC)", "#dcefd7", "#4a9a3a"], ["eq", "Championnat par équipes", "#d8eef2", "#2f9aa8"],
  ["club", "Compétition club", "#fde2d6", "#e0663a"], ["test", "Tests, réunion", "#e3e6f6", "#4a5aa8"], ["sante", "Santé, récupération", "#fbdde2", "#c0405a"], ["vac", "Vacances / week-end famille", "#eceff2", "#8a94a0"],
];
const kindOf = (k: string) => KINDS.find((x) => x[0] === k) ?? KINDS[0];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const weekLabel = (d: Date) => `${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
// Lundis du trimestre t d'une saison (T1 : du 24 août au 4 janvier ; T2 : jusqu'au 12 avril ; T3 : jusqu'au 23 août)
function weeksOf(season: string, t: number): Date[] {
  const y = Number(season.slice(0, 4));
  let d = new Date(Date.UTC(y, 7, 24, 12)); while (d.getUTCDay() !== 1) d = addDays(d, 1);
  const ends = [new Date(Date.UTC(y + 1, 0, 4, 12)), new Date(Date.UTC(y + 1, 3, 12, 12)), new Date(Date.UTC(y + 1, 7, 23, 12))];
  const all: Date[][] = [[], [], []];
  for (let k = 0; k < 3; k++) { while (d <= ends[k]) { all[k].push(d); d = addDays(d, 7); } }
  return all[t - 1];
}
type Wk = { type: string; text: string };
const parseWeeks = (raw: string | undefined): (Wk | null)[] => (raw ?? "").split("\n").map((l) => { if (!l.includes("|")) return null; const [type, ...rest] = l.split("|"); return { type: KINDS.some((k) => k[0] === type) ? type : "ent", text: rest.join("|") }; });
const serializeWeeks = (rows: Wk[]) => rows.map((r) => `${r.type}|${r.text.replace(/[\n|]/g, " ")}`).join("\n");

function ProgPage({ n, total, player, season, t, real, rows, weeks }: { n: number; total: number; player: Player; season: string; t: number; real: boolean; rows: Wk[]; weeks: Date[] }) {
  const half = Math.ceil(weeks.length / 2);
  const rowH = Math.max(40, Math.min(64, Math.floor(840 / half) - 6));
  const col = (from: number, to: number) => weeks.slice(from, to).map((d, j) => { const r = rows[from + j]; const [, , bg, bd] = kindOf(r.type); return (
    <div key={from + j} style={{ display: "flex", gap: 6, marginBottom: 6, height: rowH }}>
      <div style={{ width: 62, background: INK, color: "#fff", borderRadius: 5, textAlign: "center", display: "grid", alignContent: "center", flex: "none" }}><div style={{ fontSize: 8, letterSpacing: ".06em" }}>SEM. DU</div><b style={{ fontSize: 12 }}>{weekLabel(d)}</b></div>
      <div style={{ flex: 1, minWidth: 0, background: bg, border: `1.5px solid ${bd}`, borderRadius: 5, display: "flex", alignItems: "center", gap: 7, padding: "0 9px", fontSize: 12.5, fontWeight: 700, color: INK }}><i style={{ width: 9, height: 9, borderRadius: 9, background: bd, flex: "none" }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.text}</span></div>
    </div>); });
  const last = weeks[weeks.length - 1];
  return (
    <Page n={n} total={total} player={player} season={season} title={`Programmation${real ? " réalisée" : ""} — ${t === 1 ? "1er" : `${t}e`} trimestre`} sub={`Du lundi ${weekLabel(weeks[0])} au lundi ${weekLabel(last)} • ${real ? "ce qui a réellement été fait" : "chaque ligne correspond à une semaine (date du lundi)"}`}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 150px", gap: 12, alignItems: "start" }}>
        <div>{col(0, half)}</div><div>{col(half, weeks.length)}</div>
        <div style={{ border: `1px solid ${LINE}`, borderRadius: 6, padding: 10, background: SAND }}><b style={{ fontSize: 11, letterSpacing: ".1em" }}>LÉGENDE</b>{KINDS.map((k) => <div key={k[0]} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 10.5, marginTop: 7 }}><i style={{ width: 16, height: 12, borderRadius: 3, background: k[2], border: `1.5px solid ${k[3]}`, flex: "none" }} />{k[1]}</div>)}</div>
      </div>
    </Page>
  );
}

// ----- Bilan d'un trimestre, bilan par thème, priorités du trimestre suivant -----
const ORD = (t: number) => (t === 1 ? "1er" : `${t}e`);
const NUMCOL = ["#e0663a", "#2f9aa8", "#4a5aa8"];
const Muted = ({ children }: { children: ReactNode }) => <span style={{ color: "#9a927f", fontStyle: "italic" }}>{children}</span>;

function BilanPage({ n, total, player, season, t, rk, prios, synthese, vie }: { n: number; total: number; player: Player; season: string; t: number; rk: { start: string; now: string; goal: string }; prios: string[]; synthese: string; vie: string }) {
  return (
    <Page n={n} total={total} player={player} season={season} title={`Bilan du ${ORD(t)} trimestre`} sub="Avancement, synthèse et vie au club">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <Card label="Avancement vers l'objectif annuel" color="#e0663a" min={190}>
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead><tr style={{ color: "#6b6556", fontSize: 10.5, textAlign: "left" }}><th /><th style={{ padding: "2px 4px" }}>DÉBUT DE SAISON</th><th style={{ padding: "2px 4px" }}>AU BILAN</th><th style={{ padding: "2px 4px" }}>OBJECTIF FIN AOÛT</th></tr></thead>
            <tbody><tr><td style={{ fontWeight: 700, padding: "12px 4px" }}>Classement</td><td style={{ fontSize: 20, fontWeight: 700 }}>{rk.start || "—"}</td><td style={{ fontSize: 20, fontWeight: 700 }}>{rk.now || "—"}</td><td style={{ fontSize: 20, fontWeight: 700, color: "#e0663a" }}>{rk.goal || "—"}</td></tr></tbody>
          </table>
        </Card>
        <Card label={`Priorités du ${ORD(t)} trimestre`} color="#2f9aa8" min={190}>
          {[0, 1, 2].map((i) => <div key={i} style={{ display: "flex", gap: 14, padding: "8px 0", fontSize: 14 }}><b style={{ color: "#2f9aa8" }}>0{i + 1}</b>{prios[i] || <Muted>À définir</Muted>}</div>)}
        </Card>
      </div>
      <div style={{ marginTop: 14 }}><Card label="Synthèse du trimestre" color="#e0663a" min={250}><div style={{ fontSize: 15, lineHeight: 1.5, whiteSpace: "pre-line" }}>{synthese || <Muted>À compléter avec le coach.</Muted>}</div></Card></div>
      <div style={{ marginTop: 14 }}><Card label="Vie au club • Scolarité" color="#4a5aa8" min={150}><div style={{ fontSize: 14.5, lineHeight: 1.5, whiteSpace: "pre-line" }}>{vie || <Muted>À compléter avec le coach.</Muted>}</div></Card></div>
    </Page>
  );
}

type ThemeRow = { axis: string; color: string; goal: string; text: string };
function ThemesPage({ n, total, player, season, t, rows, part, parts }: { n: number; total: number; player: Player; season: string; t: number; rows: ThemeRow[]; part: number; parts: number }) {
  const lab = (x: string) => <div style={{ fontSize: 10.5, letterSpacing: ".1em", color: "#6b6556", fontWeight: 700, marginBottom: 6 }}>{x}</div>;
  return (
    <Page n={n} total={total} player={player} season={season} title={`Bilan par thème${parts > 1 ? ` (${part}/${parts})` : ""}`} sub={`Objectifs fixés en début de saison et bilan du ${ORD(t)} trimestre`}>
      <div style={{ display: "grid", gridTemplateColumns: "180px 1fr 1fr", gap: 12 }}><span />{lab("OBJECTIF FIXÉ")}{lab("BILAN DU " + ORD(t).toUpperCase() + " TRIMESTRE")}</div>
      <div style={{ display: "grid", gap: 10 }}>
        {rows.map((r, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "180px 1fr 1fr", gap: 12, border: `1px solid ${LINE}`, borderRadius: 6, minHeight: 150, background: "#fff" }}>
            <div style={{ background: SAND, padding: 14, display: "grid", alignContent: "center", borderRight: `1px solid ${LINE}` }}><div style={{ color: r.color, fontSize: 10.5, letterSpacing: ".1em", fontWeight: 800, textTransform: "uppercase" }}>● {r.axis}</div></div>
            <div style={{ padding: "12px 4px", fontSize: 13, color: "#655d4d", display: "grid", alignContent: "center", lineHeight: 1.4 }}>{r.goal}</div>
            <div style={{ padding: "12px 12px 12px 4px", fontSize: 13.5, display: "grid", alignContent: "center", lineHeight: 1.45, whiteSpace: "pre-line" }}>{r.text || <Muted>À compléter.</Muted>}</div>
          </div>
        ))}
      </div>
    </Page>
  );
}

function PrioPage({ n, total, player, season, t, items }: { n: number; total: number; player: Player; season: string; t: number; items: string[] }) {
  return (
    <Page n={n} total={total} player={player} season={season} title={`Priorités du ${ORD(t)} trimestre`} sub={`Axes de travail retenus à l'issue du bilan du ${ORD(t - 1)} trimestre`}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ border: `1px solid ${LINE}`, borderRadius: 14, padding: 20, minHeight: 560, background: "#fff" }}><div style={{ width: 54, height: 54, borderRadius: 54, background: NUMCOL[i], color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 18 }}>0{i + 1}</div><div style={{ marginTop: 18, fontSize: 19, lineHeight: 1.35, whiteSpace: "pre-line" }}>{items[i] || <Muted>À définir</Muted>}</div></div>)}
      </div>
    </Page>
  );
}

export default function FicheAnnuelle() {
  const { id = "", season = currentSeason() } = useParams();
  const [p, setP] = useState<Player | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [missing, setMissing] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [formOpen, setFormOpen] = useState(true);
  const [progT, setProgT] = useState(1);
  const [bilT, setBilT] = useState(1);
  const [progReal, setProgReal] = useState(false);
  const [state, setState] = useState<"" | "dirty" | "saving" | "saved" | "error">("");
  const { evals, matches } = useFollowUp(id);
  useEffect(() => { get<{ fields: Record<string, string> }>(`/players/${id}/fiche/${season}`).then((r) => { setDraft(r.fields); setFormOpen(!Object.keys(r.fields).length); setLoaded(true); }).catch(() => setLoaded(true)); }, [id, season]);
  // Enregistrement automatique 1,5 s après la dernière modification
  useEffect(() => {
    if (state !== "dirty") return;
    const t = window.setTimeout(() => { setState("saving"); put(`/players/${id}/fiche/${season}`, { fields: draft }).then(() => setState("saved")).catch(() => setState("error")); }, 1500);
    return () => window.clearTimeout(t);
  }, [draft, state, id, season]);
  useEffect(() => {
    get<Player>(`/players/${id}`).then(setP).catch(() => setMissing(true));
    get<Goal[]>(`/players/${id}/goals?season=${season}`).then(setGoals).catch(() => setGoals([]));
  }, [id, season]);
  const back = `/coach/centre/${id}?onglet=bulletins`;
  if (missing) return <div className="mx-auto max-w-3xl p-6"><Empty>Cette fiche est introuvable.</Empty><BackLink fallback={back} className="btn-clay no-underline">Retour</BackLink></div>;
  if (!p || !evals || !loaded) return <p className="p-8 text-center text-muted">Chargement…</p>;

  const ev = (t: number) => evals.find((e) => e.season === season && e.trimester === t);
  const start = ev(0);
  const seasonMatches = matches.filter((m) => [1, 2, 3].some((t) => inPeriod(m.date, season, t))).sort((a, b) => a.date.localeCompare(b.date));
  const age = ageOf(p.birthDate);
  const priorities = lines(start?.improve).slice(0, 3);
  const total = 5;
  const ff = (k: string, def: string) => (draft[k]?.trim() ? draft[k] : def);
  const orderedGoals = AXES.flatMap((a) => goals.filter((g) => g.axis === a.key));
  const axisOf = (g: Goal) => AXES.find((a) => a.key === g.axis)!;
  const bk = (t: number, i: number) => `bt${t}-${i}`;
  const goalBilanDef = (g: Goal, t: number) => { const c = checkpointAt(g, t); if (!c) return ""; return `${STATUS[c.status].label}${c.comment ? " : " + c.comment : ""}`; };
  const defs: Record<string, string> = {
    synthese: start?.appreciation?.trim() ?? "",
    forts: lines(start?.strengths).join("\n"), progresser: lines(start?.improve).join("\n"),
    prio1: priorities[0] ?? "", prio2: priorities[1] ?? "", prio3: priorities[2] ?? "",
    entraineur: "le professeur du club", objectif: p.targetRanking ?? "", depart: p.ranking ?? "",
    rkStart: p.ranking ?? "",
    ...Object.fromEntries([1, 2, 3].flatMap((t) => [[`rkT${t}`, p.ranking ?? ""], [`bsynT${t}`, ev(t)?.appreciation?.trim() ?? ""], [`vieT${t}`, ""], ...[1, 2, 3].flatMap((i) => [[`bprioT${t}-${i}`, ""], [`prioT${t}-${i}`, ""]]), ...orderedGoals.map((g, i) => [bk(t, i), goalBilanDef(g, t)])])),
    ...Object.fromEntries(AXES.map((a) => [`obj-${a.key}`, goals.filter((g) => g.axis === a.key).map((g) => g.title).join("\n")])),
  };
  const val = (k: string) => ff(k, defs[k] ?? "");
  const edit = (k: string, v: string) => { setDraft((d) => ({ ...d, [k]: v })); setState("dirty"); };
  const isVac = (d: Date) => HOLIDAYS_ZONE_C.some((h) => h.from <= iso(addDays(d, 6)) && h.to >= iso(d));
  const rowsOf = (t: number, real: boolean): Wk[] => {
    const weeks = weeksOf(season, t);
    const plan = parseWeeks(draft[`progT${t}`]); const done = parseWeeks(draft[`realT${t}`]);
    const base = (i: number): Wk => plan[i] ?? (isVac(weeks[i]) ? { type: "vac", text: "Vacances" } : { type: "ent", text: "Entraînement" });
    return weeks.map((d, i) => {
      if (!real) return base(i);
      if (done[i]) return done[i]!;
      const m = matches.find((x) => x.date.slice(0, 10) >= iso(d) && x.date.slice(0, 10) <= iso(addDays(d, 6)));
      return m ? { type: "tmc", text: m.tournament } : base(i);
    });
  };
  const bilanActive = (t: number) => t === 1 || !!ev(t) || orderedGoals.some((g) => checkpointAt(g, t)) || ["rkT", "bprioT", "bsynT", "vieT", "bt"].some((pre) => Object.keys(draft).some((k) => k.startsWith(`${pre}${t}`) && draft[k]?.trim()));
  const hasReal = (t: number) => !!draft[`realT${t}`]?.trim() || matches.some((m) => inPeriod(m.date, season, t));
  const radarOf = (t: number) => { const e = ev(t); const v: Record<string, number> = {}; EVAL_AXES.forEach((a) => { v[a.key] = axisAverage(e, a); }); return v; };

  const base: ReactNode[] = [
    // 1. Couverture
    <section key="c" className="fiche-page" style={{ width: W, height: H, boxSizing: "border-box", background: "#14202f", color: "#fff", position: "relative", overflow: "hidden", pageBreakAfter: "always", breakAfter: "page", padding: "70px 64px", fontFamily: "'DM Sans', sans-serif" }}>
      <div style={{ color: "#e9a47f", letterSpacing: ".16em", textTransform: "uppercase", fontSize: 13, fontWeight: 700 }}>Tennis Club Houdan</div>
      <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 58, fontWeight: 600, margin: "16px 0 6px", lineHeight: 1.05, color: "#fff" }}>Fiche annuelle du joueur</h1>
      <div style={{ color: "#e9a47f", letterSpacing: ".14em", textTransform: "uppercase", fontSize: 16, fontWeight: 700 }}>Saison {season.replace("-", "–")}</div>
      <div style={{ marginTop: 90, fontFamily: "'Cormorant Garamond', serif", fontSize: 54, fontWeight: 600 }}>{fullName(p)}</div>
      <p style={{ color: "#c4cbd8", fontSize: 17, margin: "8px 0" }}>{p.birthDate ? `Né le ${new Date(p.birthDate).toLocaleDateString("fr-FR")}` : "Date de naissance à renseigner"}{age !== null ? ` · ${age} ans` : ""}</p>
      <p style={{ color: "#9aa6ba", fontSize: 15 }}>Centre de compétition jeunes · {p.club || "Tennis Club Houdan"} · Entraîneur : {val("entraineur")}</p>
      <div style={{ marginTop: 70, border: "1px solid rgba(255,255,255,.25)", borderRadius: 8, padding: "22px 28px", width: 440 }}>
        <div style={{ color: "#e9a47f", letterSpacing: ".14em", textTransform: "uppercase", fontSize: 12, fontWeight: 700 }}>Objectif de classement</div>
        <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 64, fontWeight: 600, lineHeight: 1.1 }}>{val("objectif") || "—"}</div>
        <div style={{ color: "#9aa6ba", fontSize: 14 }}>Classement de départ : {val("depart") || "—"}</div>
      </div>
      <div style={{ position: "absolute", left: 64, bottom: 40, fontSize: 11.5, letterSpacing: ".14em", color: "#8794ab", fontWeight: 600 }}>DOCUMENT INDIVIDUEL • OBJECTIFS • PROGRESSION • BILANS</div>
    </section>,

    // 2. Axes prioritaires
    <Page key="a" n={2} total={total} player={p} season={season} title="Axes d'amélioration prioritaires" sub="Bilan de début de saison et priorités de travail">
      <Card label="Synthèse de début de saison" color={GOLD} min={150}>
        <div style={{ fontSize: 15, lineHeight: 1.5, whiteSpace: "pre-line" }}>{val("synthese") || <span style={{ color: "#9a927f", fontStyle: "italic" }}>Le mot du coach s'écrit dans « Évaluation de début d'année ».</span>}</div>
      </Card>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 16 }}>
        <Card label="Points forts" color="#3f7a56" min={150}><Bul items={lines(val("forts"))} /></Card>
        <Card label="À progresser" color="#b8471f" min={150}><Bul items={lines(val("progresser"))} /></Card>
      </div>
      <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 24, fontWeight: 600, margin: "22px 0 10px" }}>Priorités de la saison</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ border: `1px solid ${LINE}`, borderRadius: 6, padding: 14, minHeight: 120, background: SAND }}><div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 34, color: GOLD, fontWeight: 700 }}>0{i + 1}</div><div style={{ fontSize: 14, lineHeight: 1.4 }}>{val(`prio${i + 1}`) || <span style={{ color: "#9a927f", fontStyle: "italic" }}>À définir</span>}</div></div>)}
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 14 }}>{start && <Radar series={[{ label: "Départ", values: radarOf(0), color: GOLD }]} size={230} />}</div>
    </Page>,

    // 3. Objectifs de l'année par domaine
    <Page key="o" n={3} total={total} player={p} season={season} title="Objectifs de l'année" sub="Les missions fixées par le coach, par domaine">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {AXES.map((a) => {
          return <Card key={a.key} label={a.label} color={a.color} min={300}><Bul items={lines(val(`obj-${a.key}`))} empty="Aucun objectif pour l'instant." /></Card>;
        })}
      </div>
    </Page>,

    // 4. Bilan des trimestres
    <Page key="b" n={4} total={total} player={p} season={season} title="Bilan des trimestres" sub="Où en sont les objectifs, trimestre après trimestre">
      <div style={{ display: "grid", gap: 10 }}>
        {[1, 2, 3].map((t) => {
          const e = ev(t); const gs = goals.filter((g) => goalApplies(g, t)); const ms = matches.filter((m) => inPeriod(m.date, season, t)); const st = matchStats(ms);
          return (
            <Card key={t} label={`Trimestre ${t} · ${TRIMESTER_MONTHS[t]}`} color={t === 1 ? "#4a6d8f" : t === 2 ? "#3f7a56" : "#6f5588"} min={262}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 270px", gap: 34, alignItems: "start" }}>
                <div>
                  {gs.length ? <div style={{ display: "grid", gap: 5 }}>{gs.slice(0, 8).map((g) => { const s = statusAt(g, t); return <div key={g.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, borderBottom: `1px dotted ${LINE}`, paddingBottom: 3 }}><span>{g.title}</span><b style={{ color: s ? STATUS[s].ink : "#9a927f", whiteSpace: "nowrap" }}>{s ? STATUS[s].label : "À évaluer"}</b></div>; })}</div> : <div style={{ color: "#9a927f", fontStyle: "italic", fontSize: 13 }}>Aucun objectif ce trimestre.</div>}
                  <div style={{ marginTop: 8, fontSize: 13 }}><b>Compétition :</b> {ms.length ? `${ms.length} match${ms.length > 1 ? "s" : ""}, ${st.wins} victoire${st.wins > 1 ? "s" : ""}` : "aucun match enregistré"}</div>
                  {e?.appreciation?.trim() && <div style={{ marginTop: 6, fontSize: 13, fontStyle: "italic", color: "#4a4538" }}>« {e.appreciation.trim()} »</div>}
                </div>
                <div>{e ? <Radar series={[{ label: `T${t}`, values: radarOf(t), color: GOLD }]} size={230} /> : <div style={{ color: "#9a927f", fontStyle: "italic", fontSize: 12.5, textAlign: "center", paddingTop: 90 }}>Bulletin pas encore rempli</div>}</div>
              </div>
              {e && <div style={{ marginTop: 4, fontSize: 12.5, color: "#655d4d" }}>Moyenne générale : {fmtAvg(EVAL_AXES.reduce((s, a) => s + axisAverage(e, a), 0) / EVAL_AXES.length)} / 5</div>}
            </Card>
          );
        })}
      </div>
    </Page>,

    // 5. Compétition de la saison
    <Page key="m" n={5} total={total} player={p} season={season} title="Compétition de la saison" sub="Les matchs enregistrés par le coach">
      {seasonMatches.length ? (
        <>
          <div style={{ display: "flex", gap: 18, marginBottom: 12, fontSize: 14 }}>{(() => { const s = matchStats(seasonMatches); return <><span><b>{s.played}</b> matchs</span><span><b>{s.wins}</b> victoires</span><span><b>{s.losses}</b> défaites</span></>; })()}</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ background: SAND, textAlign: "left" }}>{["Date", "Tournoi", "Tour", "Adversaire", "Score", "Résultat"].map((h) => <th key={h} style={{ padding: "6px 8px", borderBottom: `2px solid ${INK}` }}>{h}</th>)}</tr></thead>
            <tbody>{seasonMatches.slice(0, 28).map((m) => <tr key={m.id} style={{ borderBottom: `1px solid ${LINE}` }}><td style={{ padding: "5px 8px" }}>{new Date(m.date).toLocaleDateString("fr-FR")}</td><td style={{ padding: "5px 8px" }}>{m.tournament}</td><td style={{ padding: "5px 8px" }}>{m.round}</td><td style={{ padding: "5px 8px" }}>{m.opponentRanking || "—"}</td><td style={{ padding: "5px 8px" }}>{m.score}</td><td style={{ padding: "5px 8px", fontWeight: 700, color: m.result === "Victoire" ? "#3f7a56" : "#b8471f" }}>{m.result}</td></tr>)}</tbody>
          </table>
        </>
      ) : <div style={{ color: "#9a927f", fontStyle: "italic", fontSize: 14 }}>Aucun match enregistré cette saison pour l'instant.</div>}
    </Page>,
  ];

  const prog = (t: number, real: boolean) => <ProgPage key={`p${t}${real ? "r" : ""}`} n={0} total={0} player={p} season={season} t={t} real={real} rows={rowsOf(t, real)} weeks={weeksOf(season, t)} />;
  const bilanPages = (t: number): ReactNode[] => {
    const rows: ThemeRow[] = orderedGoals.map((g, i) => ({ axis: axisOf(g).label, color: axisOf(g).color, goal: g.title, text: val(bk(t, i)) }));
    const parts = Math.max(1, Math.ceil(rows.length / 5));
    const out: ReactNode[] = [<BilanPage key={`bil${t}`} n={0} total={0} player={p} season={season} t={t} rk={{ start: val("rkStart"), now: val(`rkT${t}`), goal: val("objectif") }} prios={[1, 2, 3].map((i) => val(`bprioT${t}-${i}`))} synthese={val(`bsynT${t}`)} vie={val(`vieT${t}`)} />];
    for (let k = 0; k < parts; k++) out.push(<ThemesPage key={`th${t}-${k}`} n={0} total={0} player={p} season={season} t={t} rows={rows.slice(k * 5, k * 5 + 5)} part={k + 1} parts={parts} />);
    return out;
  };
  const prioPage = (t: number) => <PrioPage key={`pr${t}`} n={0} total={0} player={p} season={season} t={t} items={[1, 2, 3].map((i) => val(`prioT${t}-${i}`))} />;
  const ordered: ReactNode[] = [base[0], base[1], base[2], prog(1, false), ...(hasReal(1) ? [prog(1, true)] : []), base[3], ...bilanPages(1), prioPage(2), prog(2, false), ...(hasReal(2) ? [prog(2, true)] : []), ...(bilanActive(2) ? [...bilanPages(2), prioPage(3)] : []), prog(3, false), ...(hasReal(3) ? [prog(3, true)] : []), ...(bilanActive(3) ? bilanPages(3) : []), base[4]];
  const pages: ReactNode[] = ordered.map((pg, i) => (i > 0 && isValidElement(pg) ? cloneElement(pg as React.ReactElement<{ n: number; total: number }>, { n: i + 1, total: ordered.length }) : pg));

  return (
    <div className="mx-auto max-w-5xl p-4">
      <BackLink fallback={back} className="btn-outline btn-sm no-underline">Retour</BackLink>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="m-0 text-2xl">Fiche annuelle · {fullName(p)}</h1><p className="m-0 text-sm text-muted">Saison {season.replace("-", "–")} · construite avec le bilan de départ, les objectifs, les bulletins et les matchs déjà saisis.</p></div>
        <button className="btn-clay" onClick={() => setPrinting(true)}>Imprimer ou enregistrer en PDF</button>
      </div>
      <details open={formOpen} onToggle={(e) => setFormOpen(e.currentTarget.open)} className="card mt-4">
        <summary className="cursor-pointer font-semibold">Renseignements de la fiche (modifiables à tout moment)</summary>
        <p className="hint mt-2">La fiche se remplit toute seule avec ce que tu as déjà saisi (évaluation de départ, objectifs, bulletins, matchs). Ici tu complètes ou tu corriges : une ligne par point, la fiche se met à jour tout de suite et tout est enregistré automatiquement. Vide = texte automatique.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["entraineur", "Entraîneur (couverture)", 1], ["objectif", "Objectif de classement", 1], ["depart", "Classement de départ", 1], ["synthese", "Synthèse de début de saison", 4], ["forts", "Points forts (une ligne par point)", 4], ["progresser", "À progresser (une ligne par point)", 4], ["prio1", "Priorité 1", 2], ["prio2", "Priorité 2", 2], ["prio3", "Priorité 3", 2], ...AXES.map((a) => [`obj-${a.key}`, `Objectifs ${a.label.toLowerCase()} (une ligne par objectif)`, 4] as [string, string, number])] as [string, string, number][]).map(([k, label, rows]) => (
            <label key={k} className="grid gap-1 text-sm font-semibold">{label}
              <textarea className="field font-normal" rows={rows} maxLength={1500} value={draft[k] ?? defs[k] ?? ""} onChange={(e) => edit(k, e.target.value)} />
            </label>
          ))}
        </div>
        <p className="hint m-0 mt-2" role="status">{state === "saving" ? "Enregistrement…" : state === "saved" ? "✔ Enregistré" : state === "error" ? "⚠ Pas enregistré : réessaie" : state === "dirty" ? "Modifié…" : ""}</p>
      </details>
      <details className="card mt-3">
        <summary className="cursor-pointer font-semibold">Programmation semaine par semaine (prévue et réalisée)</summary>
        <p className="hint mt-2">Une ligne par semaine. Le calendrier se remplit tout seul : « Entraînement », « Vacances » pendant les vacances scolaires, et les tournois déjà saisis dans « Réalisée ». Change le type ou écris le nom de l'événement (« TMC 12 ans, Dreux »). La page « réalisée » apparaît dès qu'un match est saisi ou que tu la remplis.</p>
        <div className="mb-2 flex flex-wrap gap-2">
          {[1, 2, 3].map((t) => <button key={t} type="button" className={progT === t ? "btn-ink btn-sm" : "btn-outline btn-sm"} onClick={() => setProgT(t)}>Trimestre {t}</button>)}
          <span className="mx-1" />
          <button type="button" className={!progReal ? "btn-ink btn-sm" : "btn-outline btn-sm"} onClick={() => setProgReal(false)}>Prévue</button>
          <button type="button" className={progReal ? "btn-ink btn-sm" : "btn-outline btn-sm"} onClick={() => setProgReal(true)}>Réalisée</button>
          {progReal && <button type="button" className="btn-outline btn-sm" onClick={() => edit(`realT${progT}`, serializeWeeks(rowsOf(progT, false)))}>Copier la prévue</button>}
          <button type="button" className="btn-outline btn-sm" onClick={() => edit(`${progReal ? "real" : "prog"}T${progT}`, "")}>Tout remettre en automatique</button>
        </div>
        <div className="grid gap-1.5">
          {weeksOf(season, progT).map((d, i) => { const r = rowsOf(progT, progReal)[i]; const key = `${progReal ? "real" : "prog"}T${progT}`; const setRow = (nr: Wk) => { const all = rowsOf(progT, progReal).map((x, j) => (j === i ? nr : x)); edit(key, serializeWeeks(all)); };
            return (
              <div key={i} className="grid grid-cols-[84px_1fr] gap-2 sm:grid-cols-[84px_200px_1fr]">
                <span className="self-center text-sm font-semibold">Sem. du {weekLabel(d)}</span>
                <select className="field" aria-label={`Type, semaine du ${weekLabel(d)}`} value={r.type} onChange={(e) => setRow({ ...r, type: e.target.value })}>{KINDS.map((k) => <option key={k[0]} value={k[0]}>{k[1]}</option>)}</select>
                <input className="field col-span-2 sm:col-span-1" aria-label={`Texte, semaine du ${weekLabel(d)}`} maxLength={45} value={r.text} onChange={(e) => setRow({ ...r, text: e.target.value })} />
              </div>);
          })}
        </div>
      </details>
      <details className="card mt-3">
        <summary className="cursor-pointer font-semibold">Bilan et priorités de chaque trimestre</summary>
        <p className="hint mt-2">À remplir à la fin de chaque trimestre. Les statuts et mots du coach sur les objectifs sont repris des évaluations ; tu peux tout corriger ici.</p>
        <div className="mb-2 flex flex-wrap gap-2">{[1, 2, 3].map((t) => <button key={t} type="button" className={bilT === t ? "btn-ink btn-sm" : "btn-outline btn-sm"} onClick={() => setBilT(t)}>Bilan du trimestre {t}</button>)}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["rkStart", "Classement en début de saison", 1], [`rkT${bilT}`, "Classement au bilan", 1], ...[1, 2, 3].map((i) => [`bprioT${bilT}-${i}`, `Priorité ${i} de ce trimestre`, 2]), [`bsynT${bilT}`, "Synthèse du trimestre", 4], [`vieT${bilT}`, "Vie au club et scolarité", 3], ...(bilT < 3 ? [1, 2, 3].map((i) => [`prioT${bilT + 1}-${i}`, `Priorité ${i} du trimestre suivant`, 2]) : [])] as [string, string, number][]).map(([k, label, rows]) => (
            <label key={k} className="grid gap-1 text-sm font-semibold">{label}<textarea className="field font-normal" rows={rows} maxLength={1500} value={draft[k] ?? defs[k] ?? ""} onChange={(e) => edit(k, e.target.value)} /></label>
          ))}
        </div>
        {orderedGoals.length > 0 && <><h3 className="mb-1 mt-4 text-base">Bilan par thème : une case par objectif</h3><div className="grid gap-3">{orderedGoals.map((g, i) => (
          <label key={g.id} className="grid gap-1 text-sm font-semibold"><span><span style={{ color: axisOf(g).color }}>● {axisOf(g).label}</span> · {g.title}</span><textarea className="field font-normal" rows={2} maxLength={1500} value={draft[bk(bilT, i)] ?? defs[bk(bilT, i)] ?? ""} onChange={(e) => edit(bk(bilT, i), e.target.value)} /></label>
        ))}</div></>}
      </details>
      <div className="mt-4 overflow-x-auto"><div style={{ display: "grid", gap: 18, width: W, margin: "0 auto" }}>{pages.map((pg, i) => <div key={i} style={{ boxShadow: "0 2px 14px rgba(0,0,0,.18)", width: W, height: H }}>{pg}</div>)}</div></div>
      <PrintHost pages={printing ? pages : null} onDone={() => setPrinting(false)} />
    </div>
  );
}
