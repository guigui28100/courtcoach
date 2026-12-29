import { ReactNode, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { get, put } from "../api";
import { Radar } from "../components/Radar";
import { useFollowUp } from "../components/Suivi";
import { PrintHost } from "../components/ProgressionViews";
import { BackLink, ClubLogo, Empty } from "../components/ui";
import { AXES, EVAL_AXES, Goal, Player, STATUS, axisAverage, currentSeason, fmtAvg, fullName, goalApplies, inPeriod, matchStats, ageOf, statusAt, TRIMESTER_MONTHS } from "../types";

// Fiche annuelle du joueur du Centre de compétition : un document A4 de 5 pages fabriqué avec ce qui est déjà saisi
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

export default function FicheAnnuelle() {
  const { id = "", season = currentSeason() } = useParams();
  const [p, setP] = useState<Player | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [missing, setMissing] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [formOpen, setFormOpen] = useState(true);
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
  const defs: Record<string, string> = {
    synthese: start?.appreciation?.trim() ?? "",
    forts: lines(start?.strengths).join("\n"), progresser: lines(start?.improve).join("\n"),
    prio1: priorities[0] ?? "", prio2: priorities[1] ?? "", prio3: priorities[2] ?? "",
    entraineur: "le professeur du club", objectif: p.targetRanking ?? "", depart: p.ranking ?? "",
    ...Object.fromEntries(AXES.map((a) => [`obj-${a.key}`, goals.filter((g) => g.axis === a.key).map((g) => g.title).join("\n")])),
  };
  const val = (k: string) => ff(k, defs[k] ?? "");
  const edit = (k: string, v: string) => { setDraft((d) => ({ ...d, [k]: v })); setState("dirty"); };
  const radarOf = (t: number) => { const e = ev(t); const v: Record<string, number> = {}; EVAL_AXES.forEach((a) => { v[a.key] = axisAverage(e, a); }); return v; };

  const pages: ReactNode[] = [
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
      <div className="mt-4 overflow-x-auto"><div style={{ display: "grid", gap: 18, width: W, margin: "0 auto" }}>{pages.map((pg, i) => <div key={i} style={{ boxShadow: "0 2px 14px rgba(0,0,0,.18)", width: W, height: H }}>{pg}</div>)}</div></div>
      <PrintHost pages={printing ? pages : null} onDone={() => setPrinting(false)} />
    </div>
  );
}
