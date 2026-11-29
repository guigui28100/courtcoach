import { ReactNode, useMemo, useRef, useState } from "react";
import { Page } from "../components/ui";
import Rally3D from "../components/Rally3D";
import { balls as ballInfo, patterns as tacPatterns, pointStory, tacticReading, schemasOf } from "../tactics";
import { RANKINGS } from "../types";
import {
  Point, Setup, Who, other, lastShotIsVolley, defaultSetup, replay, serverOf, isDeuceSide, serviceBox, serverSpot, judgeServe, judgeRally, computeStats,
  pointsText, setsText, readOut, setEnding, endsWithWinner, DEPTH_LABEL, type ZGrid, pctText, COURTS, courtOf, courtBox, type CourtId, SHOTS, shotLabel, ZONE_LABEL, X1, X2, XC, Y0, Y1, NET_Y, SERVICE_LEN, type Stats, type PS,
} from "../matchStats";

/* ───────── Mémoire du navigateur (rien n'est envoyé sur Internet) ───────── */
type Stored = { id: string; setup: Setup; points: Point[]; angry: number; done: boolean; updated: string };
const KEY = "cc-matchs-direct";
function loadAll(): Stored[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function saveAll(list: Stored[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20))); } catch { /* mémoire pleine ou bloquée */ }
}

type Tap = { x: number; y: number; v?: boolean }; // v : balle volleyée (sans rebond), le point est l'endroit de la frappe
type Cur = { sn: 1 | 2; taps: Tap[]; z?: "T" | "C" | "W"; f1: boolean; fault: Tap | null; vol?: boolean; pend?: { t: Tap; kind: "serve" | "rally"; shooter?: Who } };
type Snap = { points: Point[]; cur: Cur; angry: number; last: number | null };
const freshCur = (): Cur => ({ sn: 1, taps: [], f1: false, fault: null });

export default function MatchLive() {
  const [list, setList] = useState<Stored[]>(loadAll);
  const [view, setView] = useState<"home" | "setup" | "live" | "bilan">("home");
  const [id, setId] = useState<string | null>(null);
  const match = list.find((m) => m.id === id) || null;

  const update = (m: Stored) => {
    const next = [m, ...list.filter((x) => x.id !== m.id)];
    setList(next);
    saveAll(next);
  };
  const create = (setup: Setup) => {
    const m: Stored = { id: String(Date.now()), setup, points: [], angry: 0, done: false, updated: new Date().toISOString() };
    update(m);
    setId(m.id);
    setView("live");
  };
  const remove = (mid: string) => {
    const next = list.filter((x) => x.id !== mid);
    setList(next);
    saveAll(next);
  };

  if (view === "setup") return <Setup0 onStart={create} onBack={() => setView("home")} />;
  if (view === "live" && match) return <Live m={match} onSave={update} onBilan={() => setView("bilan")} onHome={() => setView("home")} />;
  if (view === "bilan" && match) return <Bilan m={match} onUpdate={update} onBack={() => setView(match.done ? "home" : "live")} />;
  return (
    <Page>
      <h1 className="font-serif text-3xl">Analyse de match</h1>
      <p className="mt-2 max-w-xl text-muted">Pendant le match, touche l'écran à chaque endroit où la balle rebondit. L'outil comprend tout seul si la balle est bonne ou faute, qui gagne le point et tient le score.</p>
      <div className="mt-5 rounded-lg border border-line bg-white p-4 text-sm text-muted">
        <b className="text-ink">Vie privée :</b> les matchs restent sur ce téléphone ou cet ordinateur (rien n'est envoyé sur Internet). On note seulement le classement de l'adversaire, jamais son nom.
      </div>
      <button className="btn-clay mt-5 w-full sm:w-auto" onClick={() => setView("setup")}>Nouveau match</button>
      {list.length > 0 && (
        <div className="mt-8">
          <h2 className="font-serif text-xl">Mes matchs</h2>
          <ul className="mt-3 grid gap-2">
            {list.map((m) => {
              const { st } = replay(m.setup, m.points);
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{new Date(m.setup.date).toLocaleDateString("fr-FR")} · contre {m.setup.oppRank || "classement inconnu"}</div>
                    <div className="text-sm text-muted">{setsText(st) || "Pas de set terminé"} · {m.points.length} points · {m.done ? "terminé" : "en cours"}</div>
                  </div>
                  {!m.done && <button className="btn-clay min-h-10" onClick={() => { setId(m.id); setView("live"); }}>Reprendre</button>}
                  <button className="btn-outline min-h-10" onClick={() => { setId(m.id); setView("bilan"); }}>Bilan</button>
                  <button className="btn-outline min-h-10" aria-label="Supprimer ce match" onClick={() => { if (confirm("Supprimer ce match ?")) remove(m.id); }}>🗑️</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Page>
  );
}

/* ───────── 1. Préparation du match ───────── */
function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} aria-pressed={on} className={"min-h-12 flex-1 rounded-lg border-2 px-3 py-2 text-sm font-medium " + (on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}>{children}</button>;
}
function Setup0({ onStart, onBack }: { onStart: (s: Setup) => void; onBack: () => void }) {
  const [s, setS] = useState<Setup>(defaultSetup());
  const set = <K extends keyof Setup>(k: K, v: Setup[K]) => setS((x) => ({ ...x, [k]: v }));
  const nm = s.me.trim() || "mon enfant";
  return (
    <Page>
      <button className="min-h-10 text-sm text-muted" onClick={onBack}>← Retour</button>
      <h1 className="font-serif text-2xl">Préparer le match</h1>
      <div className="mt-4 grid max-w-xl gap-5">
        <label className="grid gap-1 text-sm">Prénom de l'enfant (facultatif, jamais de nom de famille)
          <input className="min-h-11 rounded-lg border border-line px-3" maxLength={30} value={s.me} onChange={(e) => set("me", e.target.value)} placeholder="Léo" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm">Son classement
            <select className="min-h-11 rounded-lg border border-line px-2" value={s.myRank} onChange={(e) => set("myRank", e.target.value)}>
              <option value="">Je ne sais pas</option>
              {RANKINGS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Classement de l'adversaire
            <select className="min-h-11 rounded-lg border border-line px-2" value={s.oppRank} onChange={(e) => set("oppRank", e.target.value)}>
              <option value="">Je ne sais pas</option>
              {RANKINGS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
        </div>
        <div>
          <div className="mb-1 text-sm">Format du match</div>
          <div className="flex gap-2">
            <Choice on={s.bestOf === 1} onClick={() => set("bestOf", 1)}>1 seul set</Choice>
            <Choice on={s.bestOf === 3} onClick={() => set("bestOf", 3)}>2 sets gagnants</Choice>
            <Choice on={s.bestOf === 5} onClick={() => set("bestOf", 5)}>3 sets gagnants</Choice>
          </div>
        </div>
        <div>
          <div className="mb-1 text-sm">Jeux par set</div>
          <div className="flex gap-2"><Choice on={s.setGames === 6} onClick={() => set("setGames", 6)}>6 jeux</Choice><Choice on={s.setGames === 4} onClick={() => set("setGames", 4)}>4 jeux (set court)</Choice></div>
        </div>
        <div>
          <div className="mb-1 text-sm">Taille du terrain (selon le niveau)</div>
          <div className="flex gap-2">
            {(Object.values(COURTS)).map((c) => <Choice key={c.id} on={(s.court ?? "normal") === c.id} onClick={() => set("court", c.id as CourtId)}>{c.label}</Choice>)}
          </div>
        </div>
        <div className="flex gap-2">
          <Choice on={!s.noAd} onClick={() => set("noAd", false)}>Avec avantage</Choice>
          <Choice on={s.noAd} onClick={() => set("noAd", true)}>Sans avantage (point décisif)</Choice>
        </div>
        {s.bestOf > 1 && (
          <div className="flex gap-2">
            <Choice on={s.finalMtb} onClick={() => set("finalMtb", true)}>3e set : super jeu décisif à 10</Choice>
            <Choice on={!s.finalMtb} onClick={() => set("finalMtb", false)}>3e set normal</Choice>
          </div>
        )}
        <div>
          <div className="mb-1 text-sm">Qui sert en premier ?</div>
          <div className="flex gap-2"><Choice on={s.first === "me"} onClick={() => set("first", "me")}>Le service de {nm}</Choice><Choice on={s.first === "opp"} onClick={() => set("first", "opp")}>L'adversaire</Choice></div>
        </div>
        <button className="btn-clay min-h-14 text-lg" onClick={() => onStart(s)}>Commencer le match</button>
      </div>
    </Page>
  );
}

/* ───────── 2. Le match en direct ───────── */
const VB = { x: -0.4, y: -2.6, w: 11.8, h: Y1 + 5.4 };
const COL = { me: "#d9822b", opp: "#2f6fa8" };

function Live({ m, onSave, onBilan, onHome }: { m: Stored; onSave: (m: Stored) => void; onBilan: () => void; onHome: () => void }) {
  const [points, setPoints] = useState<Point[]>(m.points);
  const [cur, setCur] = useState<Cur>(freshCur());
  const [angry, setAngry] = useState(m.angry);
  const [last, setLast] = useState<number | null>(null);
  const [hist, setHist] = useState<Snap[]>([]);
  const [menu, setMenu] = useState(false);
  const [view3d, setView3d] = useState(false);
  const [answered, setAnswered] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const lockUntil = useRef(0);
  const setup = m.setup;
  const court = courtOf(setup);
  const cb = courtBox(court);
  const { st, ctx } = useMemo(() => replay(setup, points), [setup, points]);
  const server = serverOf(st);
  const deuce = isDeuceSide(st);
  const nm = setup.me.trim() || "Mon enfant";
  const name = (w: Who) => (w === "me" ? nm : "Adversaire");
  const [pm, po] = pointsText(setup, st);

  const persist = (p: Point[], a: number, done = false) => onSave({ ...m, points: p, angry: a, done, updated: new Date().toISOString() });
  const snap = () => setHist((h) => [...h.slice(-150), { points, cur, angry, last }]);

  const finish = (p0: Point) => {
    snap();
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const v = cur.taps.map((q, i) => (q.v ? i : -1)).filter((i) => i >= 0);
    let p: Point = cur.taps.length ? { ...p0, t: cur.taps.map((q) => [r1(q.x), r1(q.y)] as [number, number]), ...(v.length ? { v } : {}) } : p0;
    if (!p.shot && lastShotIsVolley(p)) p = { ...p, shot: "vo" }; // le dernier coup était une volée
    lockUntil.current = Date.now() + 900;
    const np = [...points, p];
    setPoints(np);
    setCur(freshCur());
    setLast(np.length - 1);
    const done = replay(setup, np).st.done;
    persist(np, angry, done);
    if (done) onBilan();
  };
  const fault = (shooter: Who, at: Tap | null) => {
    // faute pendant l'échange (dehors ou filet)
    finish({ w: other(shooter), s: server, f1: cur.f1, k: "ue", by: shooter, len: cur.taps.length, z: cur.z, f: at ? [Math.round(at.x * 10) / 10, Math.round(at.y * 10) / 10] : undefined, fk: at ? "out" : "net" });
  };
  const serveFault = (at: Tap | null) => {
    if (cur.sn === 1) { snap(); setCur({ ...freshCur(), sn: 2, fault: at }); setLast(null); }
    else finish({ w: other(server), s: server, f1: false, k: "df", by: server, len: 0 });
  };

  const onTap = (e: React.PointerEvent<SVGSVGElement>) => {
    if (st.done || !svg.current) return;
    if (Date.now() < lockUntil.current) return; // évite un double toucher qui lancerait le point suivant
    const pt = svg.current.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const ctm = svg.current.getScreenCTM();
    if (!ctm) return;
    const p = pt.matrixTransform(ctm.inverse());
    const t = { x: p.x, y: p.y };
    if (cur.taps.length === 0) {
      const j = judgeServe(server, deuce, t.x, t.y, court);
      if (j.ok) { snap(); setLast(null); setCur({ ...cur, taps: [t], z: j.z, f1: cur.sn === 1, fault: null, pend: undefined }); }
      else setCur({ ...cur, pend: { t, kind: "serve" } }); // faute possible : on demande confirmation, rien ne compte avant
      return;
    }
    const j = judgeRally(server, cur.taps.length, t.x, t.y, court, !!cur.vol);
    if (cur.vol) {
      // volée : on note où elle est frappée ; hors du côté de l'autre joueur, on ne fait rien
      if (j.kind === "in") { snap(); setCur({ ...cur, vol: false, pend: undefined, taps: [...cur.taps, { ...t, v: true }] }); }
      return;
    }
    if (j.kind === "in") { snap(); setCur({ ...cur, pend: undefined, taps: [...cur.taps, t] }); }
    else if (j.kind === "same") { setCur({ ...cur, pend: undefined, taps: [...cur.taps.slice(0, -1), { ...t, v: cur.taps[cur.taps.length - 1]?.v }] }); }
    else setCur({ ...cur, pend: { t, kind: "rally", shooter: j.shooter } }); // balle dehors : confirmation demandée
  };
  const confirmFault = () => {
    const pd = cur.pend;
    if (!pd) return;
    if (pd.kind === "serve") serveFault(pd.t);
    else fault(pd.shooter ?? shooterNext, pd.t);
  };
  // « Point terminé » : le coach dit lui-même qui gagne le point ; la raison (coup gagnant, faute…) se précise juste après
  const endPoint = (w: Who) => {
    const n = cur.taps.length;
    if (n === 0) {
      if (w === server) finish({ w, s: server, f1: cur.sn === 1, k: "ace", by: w, len: 0 });
      else finish({ w, s: server, f1: false, k: "df", by: server, len: 0 });
      return;
    }
    const lastHit: Who = (n - 1) % 2 === 0 ? server : other(server);
    finish({ w, s: server, f1: cur.f1, k: w === lastHit && n === 1 ? "ace" : "win", by: w, len: n, z: cur.z });
  };
  const net = () => {
    if (cur.taps.length === 0) serveFault(null);
    else fault(cur.taps.length % 2 === 0 ? server : other(server), null);
  };
  const lastVolley = !!cur.taps[cur.taps.length - 1]?.v;
  const noReturn = () => {
    const n = cur.taps.length;
    if (n === 0 || lastVolley) return;
    const shooter = (n - 1) % 2 === 0 ? server : other(server);
    finish({ w: shooter, s: server, f1: cur.f1, k: n === 1 ? "ace" : "win", by: shooter, len: n, z: cur.z });
  };
  const undo = () => {
    const h = hist[hist.length - 1];
    if (!h) return;
    setHist(hist.slice(0, -1));
    setPoints(h.points); setCur(h.cur); setAngry(h.angry); setLast(h.last);
    persist(h.points, h.angry);
  };
  const edit = (f: (p: Point) => Point) => {
    if (last === null || !points[last]) return;
    const np = points.map((p, i) => (i === last ? f(p) : p));
    setPoints(np); persist(np, angry);
  };
  const lp = last !== null ? points[last] : null;
  const showChips = lp && cur.taps.length === 0 && cur.sn === 1;
  const next = cur.taps.length;
  const shooterNext = next % 2 === 0 ? server : other(server);
  const volleyer = other(shooterNext); // celui qui reprend la balle de volée (frappe la balle d'après)
  const helper = next === 0
    ? `Service de ${name(server)} (${cur.sn === 1 ? "1re balle" : "2e balle"}) : touche l'endroit où la balle retombe`
    : cur.vol
      ? `${name(volleyer)} reprend la balle de volée : touche l'endroit où il la frappe (de son côté du filet).`
      : lastVolley
        ? `${name(shooterNext)} a volleyé. Balle ${next + 1} : touche où elle rebondit, hors du court si elle est faute.`
        : `Balle ${next + 1} : coup de ${name(shooterNext)}. Touche où elle rebondit, hors du court si elle est faute.`;
  const box = next === 0 ? serviceBox(server, deuce, court) : null;
  const spot = serverSpot(server, deuce, court);
  const lastShooterName = next > 0 ? name((next - 1) % 2 === 0 ? server : other(server)) : "";

  const why = (p: Point) =>
    p.k === "ace" ? "Ace" : p.k === "df" ? "Double faute" : p.k === "win" ? "Coup gagnant" : p.k === "ue" ? `Faute directe de ${name(p.by)}` : `Faute provoquée de ${name(p.by)}`;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-2 px-0.5 py-2" style={{ minHeight: "calc(100dvh - 8rem)" }}>
      <div className="sticky top-0 z-20 flex flex-col gap-1 bg-chalk pb-1">
      {/* Tableau de score */}
      <div className="rounded-lg bg-ink px-3 py-2 text-white">
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 text-sm">
          {(["me", "opp"] as Who[]).map((w) => (
            <div key={w} className="contents">
              <div className="flex min-w-0 items-center gap-1.5 truncate">
                <span aria-label={server === w ? "au service" : ""} className={"inline-block size-2.5 rounded-full " + (server === w ? "bg-yellow-300" : "bg-transparent")} />
                <span className="truncate font-medium">{name(w)}</span>
                <span className="text-xs text-white/60">{w === "me" ? setup.myRank : setup.oppRank}</span>
              </div>
              <div className="text-right tabular-nums text-white/80">{w === "me" ? st.gm : st.go}</div>
              <div className="min-w-10 text-right text-lg font-semibold tabular-nums">{w === "me" ? pm : po}</div>
            </div>
          ))}
        </div>
        <div className="mt-1 text-xs text-white/60">{setsText(st) ? "Sets : " + setsText(st) + " · " : ""}{st.tb ? "Jeu décisif" : st.mtb ? "Super jeu décisif" : "Jeux en cours"}</div>
      </div>

      <p className="min-h-10 text-center text-sm font-medium" aria-live="polite">{helper}</p>
      </div>

      {/* Terrain */}
      <div className="relative flex-1">
        <svg
          ref={svg}
          viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
          className="mx-auto block w-full select-none rounded-lg bg-[#c8643c]"
          style={{ touchAction: "none", minHeight: 420 }}
          onPointerDown={onTap}
          role="img"
          aria-label="Terrain de tennis : touche l'endroit où la balle rebondit"
        >
          <rect x={VB.x} y={VB.y} width={VB.w} height={VB.h} fill="#b5532f" />
          <rect x={cb.x1 - 1.2} y={cb.y0 - 3} width={cb.x2 - cb.x1 + 2.4} height={cb.y1 - cb.y0 + 6} fill="#c8643c" />
          <g stroke="#fff" strokeWidth={0.12} fill="none">
            <rect x={cb.x1} y={cb.y0} width={cb.x2 - cb.x1} height={cb.y1 - cb.y0} />
            <line x1={cb.x1} y1={NET_Y - court.serv} x2={cb.x2} y2={NET_Y - court.serv} />
            <line x1={cb.x1} y1={NET_Y + court.serv} x2={cb.x2} y2={NET_Y + court.serv} />
            <line x1={XC} y1={NET_Y - court.serv} x2={XC} y2={NET_Y + court.serv} />
          </g>
          <line x1={cb.x1 - 1} y1={NET_Y} x2={cb.x2 + 1} y2={NET_Y} stroke="#222" strokeWidth={0.35} />
          {box && <rect x={box.x1} y={box.y1} width={box.x2 - box.x1} height={box.y2 - box.y1} fill="#ffe36b" fillOpacity={0.4} stroke="#ffe36b" strokeWidth={0.18} />}
          {next === 0 && <circle cx={spot.x} cy={spot.y} r={0.55} fill="#fff" stroke="#222" strokeWidth={0.1} />}
          <text x={VB.x + 0.3} y={cb.y0 - 1.8} fontSize={0.9} fill="#fff" fillOpacity={0.8}>Adversaire</text>
          <text x={VB.x + 0.3} y={cb.y1 + 2.2} fontSize={0.9} fill="#fff" fillOpacity={0.8}>{nm}</text>
          {cur.pend && (
            <g>
              <circle cx={cur.pend.t.x} cy={cur.pend.t.y} r={0.9} fill="#b91c1c" fillOpacity={0.35} stroke="#b91c1c" strokeWidth={0.15} strokeDasharray="0.3 0.2" />
              <text x={cur.pend.t.x} y={cur.pend.t.y + 0.5} fontSize={1.5} textAnchor="middle" fill="#fff" stroke="#b91c1c" strokeWidth={0.1}>✕</text>
            </g>
          )}
          {cur.fault && <text x={cur.fault.x} y={cur.fault.y + 0.4} fontSize={1.6} textAnchor="middle" fill="#fff" stroke="#b91c1c" strokeWidth={0.1}>✕</text>}
          {cur.taps.map((t, i) => {
            const shooter = i % 2 === 0 ? server : other(server);
            return (
              <g key={i}>
                {t.v ? (
                  <rect x={t.x - 0.6} y={t.y - 0.6} width={1.2} height={1.2} transform={`rotate(45 ${t.x} ${t.y})`} fill={COL[shooter]} stroke="#fff" strokeWidth={0.12} strokeDasharray="0.3 0.2" />
                ) : (
                  <circle cx={t.x} cy={t.y} r={0.62} fill={COL[shooter]} stroke="#fff" strokeWidth={0.12} />
                )}
                <text x={t.x} y={t.y + 0.28} fontSize={0.8} textAnchor="middle" fill="#fff" fontWeight={700}>{i + 1}</text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Résultat du dernier point + précisions facultatives */}
      {showChips && lp && (
        <div className="rounded-lg border border-line bg-white p-2 text-sm" role="status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span><b>Point pour {name(lp.w)}</b> · {why(lp)}</span>
            <button className="min-h-9 rounded border border-line px-2 text-xs" onClick={() => setView3d(true)}>🎬 Revoir en 3D</button>
            <button className="min-h-9 rounded border border-line px-2 text-xs" onClick={() => edit((p) => ({ ...p, w: other(p.w), by: p.k === "df" || p.k === "ace" ? p.by : other(p.by), k: p.k === "ace" || p.k === "df" ? "win" : p.k }))}>↔ Inverser</button>
          </div>
          <div className={"mt-2 rounded-lg border-2 p-2 " + (answered === last ? "border-green-600" : "border-[#d9822b] bg-[#fff6ea]")}>
            <div className="mb-1.5 font-semibold">Le point s'est-il terminé par un coup gagnant ?</div>
            {lp.k === "ace" || lp.k === "df" ? (
              <p>{lp.k === "ace" ? "🏆 Oui : c'est un ace (coup gagnant)." : "Non : double faute."}</p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {([["win", "🏆 Oui, coup gagnant"], ["fe", "Non : faute provoquée"], ["ue", "Non : faute directe"]] as const).map(([k, l]) => (
                  <button key={k} aria-pressed={lp.k === k && answered === last} className={"min-h-12 rounded-lg border-2 px-1 text-xs font-medium " + (lp.k === k && answered === last ? "border-ink bg-ink text-white" : "border-line bg-white")} onClick={() => { edit((p) => setEnding(p, k)); setAnswered(last); }}>{l}</button>
                ))}
              </div>
            )}
            {answered !== last && lp.k !== "ace" && lp.k !== "df" && <p className="mt-1 text-xs text-muted">Choix proposé : {lp.k === "win" ? "coup gagnant" : lp.k === "fe" ? "faute provoquée" : "faute directe"}. Touche un bouton pour confirmer, ou continue le match.</p>}
          </div>
          {(lp.k === "ue" || lp.k === "fe") && (
            <div className="mt-2 rounded-lg border-2 border-line p-2">
              <div className="mb-1.5 font-semibold">La faute de {name(lp.by)} : en coup droit ou en revers ?</div>
              <div className="grid grid-cols-2 gap-2">
                {([["cd", "Coup droit"], ["rv", "Revers"]] as const).map(([id, l]) => (
                  <button key={id} aria-pressed={lp.shot === id} className={"min-h-12 rounded-lg border-2 text-sm font-semibold " + (lp.shot === id ? "border-ink bg-ink text-white" : "border-line bg-white")} onClick={() => edit((p) => ({ ...p, shot: p.shot === id ? undefined : id }))}>{l}</button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted">Pour un autre coup (volée, smash, lob…), utilise la ligne « Coup » dessous.</p>
            </div>
          )}
          {last !== null && lp.t && lp.t.length > 1 && ctx[last] && (
            <div className="mt-2 rounded-lg border-2 border-line p-2">
              <div className="mb-1 text-sm font-semibold">🧠 Schéma tactique employé</div>
              <SchemaList list={schemasOf(setup, lp, ctx[last].deuce)} nm={nm} />
            </div>
          )}
          {lp.k !== "ace" && lp.k !== "df" && (
            <div className="mt-1 flex flex-wrap gap-1">
              <span className="text-xs text-muted">Coup :</span>
              {SHOTS.map((s) => (
                <button key={s.id} className={"min-h-9 rounded-full border px-2 text-xs " + (lp.shot === s.id ? "border-ink bg-ink text-white" : "border-line")} onClick={() => edit((p) => ({ ...p, shot: p.shot === s.id ? undefined : s.id }))}>{s.label}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {view3d && lp && last !== null && (
        <div className="fixed inset-0 z-50 overflow-auto bg-chalk p-3">
          <div className="mx-auto max-w-2xl">
            <button className="min-h-11 rounded border border-line bg-white px-3" onClick={() => setView3d(false)}>✕ Fermer</button>
            <Replay m={{ ...m, points }} nm={nm} startAt={last} onEdit={(k, f) => { const np = points.map((q, j) => (j === k ? f(q) : q)); setPoints(np); persist(np, angry); }} />
          </div>
        </div>
      )}

      {/* Boutons */}
      {cur.pend && (
        <div className="rounded-lg border-2 border-red-600 bg-red-50 p-2" role="alert">
          <div className="mb-1.5 text-sm font-semibold">
            {cur.pend.kind === "serve" ? "Balle en dehors de la boîte de service : c'est une faute de service ?" : "Balle en dehors du court : c'est une faute ?"}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="min-h-12 rounded-lg border-2 border-red-700 bg-red-700 text-sm font-medium text-white" onClick={confirmFault}>Oui, c'est une faute</button>
            <button className="min-h-12 rounded-lg border-2 border-line bg-white text-sm font-medium" onClick={() => setCur({ ...cur, pend: undefined })}>Non, annuler ce toucher</button>
          </div>
        </div>
      )}
      {next >= 1 && (
        <div className="rounded-lg border-2 border-line bg-white p-2">
          <div className="mb-1.5 text-sm font-semibold">Volée (balle reprise avant le rebond)</div>
          <div className="grid grid-cols-2 gap-2">
            {(["me", "opp"] as Who[]).map((w) => {
              const ok = w === volleyer;
              const on = ok && !!cur.vol;
              return (
                <button
                  key={w}
                  aria-pressed={on}
                  disabled={!ok}
                  className={"min-h-12 rounded-lg border-2 px-1 text-sm font-medium disabled:opacity-40 " + (on ? "text-white" : "bg-white")}
                  style={{ borderColor: COL[w], background: on ? COL[w] : undefined }}
                  onClick={() => setCur({ ...cur, vol: !cur.vol })}
                >
                  {on ? `Volée de ${name(w)} : touche où il la frappe (re-touche pour annuler)` : `Volée de ${name(w)}`}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted">Seul le joueur qui frappe la balle suivante peut volleyer ; l'autre bouton est grisé. Si tu as oublié une balle, touche-la d'abord.</p>
        </div>
      )}
      <div className="rounded-lg border-2 border-ink bg-white p-2">
        <div className="mb-1.5 text-sm font-semibold">🏁 Le point est terminé ? Touche le gagnant :</div>
        <div className="grid grid-cols-2 gap-2">
          <button className="min-h-12 rounded-lg border-2 text-sm font-semibold text-white" style={{ background: COL.me, borderColor: COL.me }} onClick={() => endPoint("me")}>Point pour {name("me")}</button>
          <button className="min-h-12 rounded-lg border-2 text-sm font-semibold text-white" style={{ background: COL.opp, borderColor: COL.opp }} onClick={() => endPoint("opp")}>Point pour {name("opp")}</button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button className="min-h-12 rounded-lg border-2 border-line bg-white text-sm font-medium" onClick={net}>Filet</button>
        <button className="min-h-12 rounded-lg border-2 border-ink bg-ink text-sm font-medium text-white disabled:opacity-40" disabled={next === 0 || lastVolley} onClick={noReturn}>
          {next === 1 ? "Ace" : next > 1 ? `Pas de retour : point à ${lastShooterName}` : "Pas de retour"}
        </button>
        <button className="min-h-12 rounded-lg border-2 border-line bg-white text-sm font-medium disabled:opacity-40" disabled={!hist.length} onClick={undo}>↩ Annuler</button>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <button className="min-h-10 rounded border border-line bg-white px-3" onClick={() => { const a = angry + 1; setAngry(a); persist(points, a); }}>😤 Énervé ({angry})</button>
        <button className="min-h-10 rounded border border-line bg-white px-3" onClick={() => setMenu(!menu)}>⋯ Plus</button>
      </div>
      {menu && (
        <div className="grid gap-2 rounded-lg border border-line bg-white p-3 text-sm">
          <button className="min-h-11 rounded border border-line" onClick={onBilan}>📊 Voir le bilan maintenant</button>
          <button className="min-h-11 rounded border border-line" onClick={() => { if (confirm("Terminer le match ?")) { persist(points, angry, true); onBilan(); } }}>🏁 Terminer le match</button>
          <button className="min-h-11 rounded border border-line" onClick={onHome}>← Mes matchs (le match reste enregistré)</button>
        </div>
      )}
    </div>
  );
}

/* ───────── Revoir le match point par point (3D) ───────── */
const PTS = ["0", "15", "30", "40", "Av"];
function scoreLabel(c: ReturnType<typeof replay>["ctx"][number]) {
  const pts = c.tb || c.mtb ? `${c.pm}-${c.po}` : c.pm >= 3 && c.po >= 3 ? (c.pm === c.po ? "40-40" : c.pm > c.po ? "Av-40" : "40-Av") : `${PTS[Math.min(c.pm, 3)]}-${PTS[Math.min(c.po, 3)]}`;
  return `Set ${c.set + 1} · jeux ${c.gm}-${c.go} · ${pts}`;
}
function Replay({ m, nm, startAt = 0, onEdit }: { m: Stored; nm: string; startAt?: number; onEdit?: (k: number, f: (p: Point) => Point) => void }) {
  const { ctx } = useMemo(() => replay(m.setup, m.points), [m]);
  const n = m.points.length;
  const [i, setI] = useState(Math.min(startAt, Math.max(0, n - 1)));
  const [auto, setAuto] = useState(false);
  const [only, setOnly] = useState(false);
  const [onlyWin, setOnlyWin] = useState(false);
  if (!n) return null;
  const winners = m.points.filter(endsWithWinner).length;
  const withT = (k: number) => !!m.points[k].t?.length;
  const step = (d: 1 | -1) => {
    let k = i + d;
    while (k >= 0 && k < n && ((only && m.points[k].len < 5) || (onlyWin && !endsWithWinner(m.points[k])))) k += d;
    if (k >= 0 && k < n) setI(k);
  };
  const p = m.points[i];
  const c = ctx[i];
  const name = (w: Who) => (w === "me" ? nm : "l'adversaire");
  const why = p.k === "ace" ? "ace" : p.k === "df" ? "double faute" : p.k === "win" ? "coup gagnant" : p.k === "ue" ? `faute directe de ${name(p.by)}` : `faute provoquée de ${name(p.by)}`;
  return (
    <div className="mt-2">
      <div className="flex items-center gap-2">
        <button type="button" className="min-h-11 rounded-lg border-2 border-line bg-white px-3 font-medium disabled:opacity-40" disabled={i === 0} onClick={() => step(-1)} aria-label="Point précédent">◀</button>
        <div className="min-w-0 flex-1 text-center">
          <div className="font-semibold">Point {i + 1} sur {n}</div>
          <div className="text-xs text-muted">{scoreLabel(c)} · service de {name(c.s)}</div>
        </div>
        <button type="button" className="min-h-11 rounded-lg border-2 border-line bg-white px-3 font-medium disabled:opacity-40" disabled={i >= n - 1} onClick={() => step(1)} aria-label="Point suivant">▶</button>
      </div>
      <input type="range" aria-label="Choisir le point" className="mt-2 w-full" min={0} max={n - 1} value={i} onChange={(e) => setI(Number(e.target.value))} />
      <p className="my-2 rounded-lg bg-white p-2 text-sm"><b>Point pour {p.w === "me" ? nm : "l'adversaire"}</b> · {endsWithWinner(p) ? <b className="rounded bg-green-100 px-1.5 text-green-900">🏆 Terminé par un coup gagnant{p.k === "ace" ? " (ace)" : ""}</b> : <span>pas de coup gagnant : {why}</span>} · {p.len} balle{p.len > 1 ? "s" : ""}</p>
      {onEdit && p.k !== "ace" && p.k !== "df" && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted">Comment le point s'est terminé :</span>
          {([["win", "🏆 Coup gagnant"], ["fe", "Faute provoquée"], ["ue", "Faute directe"]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={p.k === k} className={"min-h-9 rounded-full border px-2.5 " + (p.k === k ? "border-ink bg-ink text-white" : "border-line bg-white")} onClick={() => onEdit(i, (q) => setEnding(q, k))}>{l}</button>
          ))}
        </div>
      )}
      {withT(i) ? (
        <Rally3D
          setup={m.setup}
          point={p}
          deuce={c.deuce}
          names={{ me: nm, opp: "Adversaire" }}
          onEnd={() => { if (auto) window.setTimeout(() => step(1), 1100); }}
        />
      ) : (
        <p className="rounded-lg border border-line bg-white p-3 text-sm text-muted">Pas de trajectoire pour ce point ({p.k === "df" ? "double faute : aucune balle rentrée" : "match noté avant cette option"}).</p>
      )}
      {withT(i) && (() => {
        const b = ballInfo(m.setup, p, c.deuce);
        if (!b) return null;
        return (
          <div className="mt-2 rounded-lg border border-line bg-white p-3 text-sm">
            <div className="font-semibold">Schéma tactique de ce point</div>
            <p className="mt-1">{pointStory(b, p, nm)}</p>
            <SchemaList list={schemasOf(m.setup, p, c.deuce)} nm={nm} />
            <ol className="mt-2 grid gap-1 text-xs text-muted">
              {b.map((x) => <li key={x.i}><b className="text-ink">{x.i + 1}.</b> {x.hitter === "me" ? nm : "Adversaire"} : {x.label}</li>)}
            </ol>
          </div>
        );
      })()}
      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Enchaîner les points tout seul</label>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={onlyWin} onChange={(e) => setOnlyWin(e.target.checked)} /> Seulement les coups gagnants ({winners})</label>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Seulement les échanges de 5 balles ou plus</label>
      </div>
    </div>
  );
}

/* ───────── Zones du terrain ───────── */
function ZoneMap({ grid, serve, depthTop }: { grid: ZGrid; serve?: boolean; depthTop: "fond" | "filet" }) {
  const total = grid.reduce((a, c) => a + c.n, 0);
  const cols = serve ? ["Sur la T", "Au corps", "Extérieur"] : ["Gauche", "Centre", "Droite"];
  const rows = depthTop === "fond" ? [2, 1, 0] : [0, 1, 2];
  if (!total) return <p className="text-sm text-muted">Pas encore de balle notée ici.</p>;
  return (
    <div>
      <div className="mb-1 grid grid-cols-3 gap-1 pl-0 text-center text-xs text-muted">{cols.map((c) => <span key={c}>{c}</span>)}</div>
      <div className="grid gap-1">
        {rows.map((d) => (
          <div key={d} className="grid grid-cols-3 gap-1">
            {[0, 1, 2].map((l) => {
              const c = grid[d * 3 + l];
              const w = c.n ? Math.round((c.won / c.n) * 100) : null;
              const bg = w === null ? "#eee" : w >= 55 ? "#cfe8d4" : w <= 45 ? "#f4cfc8" : "#ece6c8";
              return (
                <div key={l} className="rounded p-1.5 text-center text-xs text-ink" style={{ background: bg }} title={DEPTH_LABEL[d]}>
                  <div className="font-semibold">{c.n ? `${Math.round((c.n / total) * 100)} %` : "—"}</div>
                  <div>{c.n ? `gagné ${w} %` : ""}</div>
                  <div className="text-[11px] text-ink/70">{c.n ? `perdu ${100 - (w ?? 0)} %` : ""}</div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-1 text-center text-xs text-muted">{depthTop === "fond" ? "↑ fond du court · filet en bas ↓" : "↑ filet · fond du court en bas ↓"}</div>
    </div>
  );
}
function ZonesBlock({ s, nm }: { s: Stats; nm: string }) {
  const [who, setWho] = useState<Who>("me");
  const [kind, setKind] = useState<"rally" | "ret" | "serve">("rally");
  const z = s.zones[who];
  const e = s.errs[who];
  const opp = who === "me" ? "l'adversaire" : nm;
  return (
    <>
      <h2 className="mt-6 font-serif text-xl">Où tombent les balles</h2>
      <p className="text-sm text-muted">Chaque case : part des balles jouées là, puis points gagnés et perdus quand la balle a été jouée dans cette zone (vue de l'écran, chez {opp}).</p>
      <div className="mt-2 flex gap-2">
        <Choice on={who === "me"} onClick={() => setWho("me")}>{nm}</Choice>
        <Choice on={who === "opp"} onClick={() => setWho("opp")}>Adversaire</Choice>
      </div>
      <div className="mt-2 flex gap-2">
        <Choice on={kind === "rally"} onClick={() => setKind("rally")}>Échanges</Choice>
        <Choice on={kind === "ret"} onClick={() => setKind("ret")}>Retours</Choice>
        <Choice on={kind === "serve"} onClick={() => setKind("serve")}>Service</Choice>
      </div>
      <div className="mt-3 max-w-md">
        <ZoneMap grid={z[kind]} serve={kind === "serve"} depthTop={who === "me" ? "fond" : "filet"} />
      </div>
      <p className="mt-3 text-sm text-muted">Fautes de {who === "me" ? nm : "l'adversaire"} : {e.net} au filet · {e.long} trop longues · {e.wide} sur le côté.</p>
    </>
  );
}

function SchemaList({ list, nm }: { list: ReturnType<typeof schemasOf>; nm: string }) {
  if (!list.length) return <p className="mt-2 text-xs text-muted">Aucun schéma tactique particulier repéré dans ce point.</p>;
  return (
    <ul className="mt-2 grid gap-1.5">
      {list.map((s) => (
        <li key={s.who + s.id} className="rounded-lg border-l-4 bg-chalk px-3 py-2 text-sm" style={{ borderColor: s.who === "me" ? COL.me : COL.opp }}>
          <b>{s.label}</b> <span className="text-muted">· {s.who === "me" ? nm : "Adversaire"}</span>
          <div className="text-xs text-muted">{s.text}</div>
        </li>
      ))}
    </ul>
  );
}

function TacticsBlock({ m, nm }: { m: Stored; nm: string }) {
  const rows = useMemo(() => tacPatterns(m.setup, m.points), [m]);
  const read = tacticReading(rows, nm);
  const used = rows.filter((r) => r.me.n + r.opp.n > 0);
  return (
    <>
      <h2 className="mt-6 font-serif text-xl">Les schémas tactiques utilisés</h2>
      <ul className="mt-2 grid gap-2">{read.map((t, k) => <li key={k} className="rounded-lg border border-line bg-white p-3 text-sm">{t}</li>)}</ul>
      {used.length > 0 && (
        <table className="mt-3 w-full max-w-xl text-sm">
          <thead><tr className="text-left text-muted"><th>Schéma</th><th>{nm}</th><th>Adversaire</th></tr></thead>
          <tbody>
            {used.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <td className="py-2 pr-2"><div className="font-medium">{r.label}</div><div className="text-xs text-muted">{r.help}</div></td>
                <td className="py-2">{r.me.n ? `${r.me.n} fois · ${pctText(r.me.won, r.me.n)} gagnés` : "—"}</td>
                <td className="py-2">{r.opp.n ? `${r.opp.n} fois · ${pctText(r.opp.won, r.opp.n)} gagnés` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/* ───────── 3. Bilan ───────── */
function Row({ label, a, b }: { label: string; a: ReactNode; b: ReactNode }) {
  return <tr className="border-t border-line"><td className="py-2 pr-2 text-right font-semibold tabular-nums">{a}</td><td className="px-2 py-2 text-center text-muted">{label}</td><td className="py-2 pl-2 font-semibold tabular-nums">{b}</td></tr>;
}
function Bilan({ m, onBack, onUpdate }: { m: Stored; onBack: () => void; onUpdate: (m: Stored) => void }) {
  const s: Stats = useMemo(() => computeStats(m.setup, m.points), [m]);
  const { st } = useMemo(() => replay(m.setup, m.points), [m]);
  const nm = m.setup.me.trim() || "Mon enfant";
  const a = s.me, b = s.opp;
  const lines = readOut(m.setup, s);
  const shotIds = Array.from(new Set([...Object.keys(a.shots), ...Object.keys(b.shots)]));
  const pe = (p: PS) => p.ue + p.fe + p.df;
  const maxM = Math.max(1, ...s.momentum.map(Math.abs));
  const W = 300, H = 90;
  const pts = s.momentum.map((v, i) => `${(i / Math.max(1, s.momentum.length - 1)) * W},${H / 2 - (v / maxM) * (H / 2 - 4)}`).join(" ");
  return (
    <Page>
      <button className="min-h-10 text-sm text-muted" onClick={onBack}>← Retour</button>
      <h1 className="font-serif text-2xl">Bilan du match</h1>
      <div className="mt-3 rounded-lg bg-ink p-4 text-white">
        <div className="text-sm text-white/70">{new Date(m.setup.date).toLocaleDateString("fr-FR")} · terrain {courtOf(m.setup).label} · contre un joueur classé {m.setup.oppRank || "?"}</div>
        <div className="mt-1 text-2xl font-semibold">{setsText(st) || "—"}</div>
        <div className="text-sm text-white/80">{st.done ? (st.winner === "me" ? `Victoire de ${nm}` : "Défaite") : "Match non terminé"} · {s.total} points · {s.games.me}-{s.games.opp} en jeux</div>
      </div>

      <h2 className="mt-6 font-serif text-xl">En quelques phrases</h2>
      <ul className="mt-2 grid gap-2">{lines.map((l, i) => <li key={i} className="rounded-lg border border-line bg-white p-3 text-sm">{l}</li>)}</ul>

      <h2 className="mt-6 font-serif text-xl">Comparaison</h2>
      <table className="mt-2 w-full max-w-xl text-sm"><thead><tr><th className="w-1/3 text-right">{nm}</th><th /><th className="w-1/3 text-left">Adversaire</th></tr></thead><tbody>
        <Row label="Points gagnés" a={`${a.won} (${pctText(a.won, s.total)})`} b={`${b.won} (${pctText(b.won, s.total)})`} />
        <Row label="Coups gagnants" a={a.winners} b={b.winners} />
        <Row label="Fautes directes" a={a.ue} b={b.ue} />
        <Row label="Fautes provoquées" a={a.fe} b={b.fe} />
        <Row label="Fautes en tout" a={pe(a)} b={pe(b)} />
        <Row label="Aces" a={a.aces} b={b.aces} />
        <Row label="Doubles fautes" a={a.df} b={b.df} />
        <Row label="1res balles dedans" a={pctText(a.first, a.serveN)} b={pctText(b.first, b.serveN)} />
        <Row label="Points gagnés sur 1re balle" a={pctText(a.firstWon, a.first)} b={pctText(b.firstWon, b.first)} />
        <Row label="Points gagnés sur 2e balle" a={pctText(a.secondWon, a.secondN)} b={pctText(b.secondWon, b.secondN)} />
        <Row label="Points gagnés au retour" a={pctText(a.retWon, a.retN)} b={pctText(b.retWon, b.retN)} />
        <Row label="Retour sur 1re balle gagné" a={pctText(a.ret1Won, a.ret1N)} b={pctText(b.ret1Won, b.ret1N)} />
        <Row label="Retour sur 2e balle gagné" a={pctText(a.ret2Won, a.ret2N)} b={pctText(b.ret2Won, b.ret2N)} />
        <Row label="Balles de break jouées" a={`${a.bpConv}/${a.bpChances}`} b={`${b.bpConv}/${b.bpChances}`} />
        <Row label="Balles de break sauvées" a={`${a.bpSaved}/${a.bpFaced}`} b={`${b.bpSaved}/${b.bpFaced}`} />
        <Row label="Points importants gagnés" a={pctText(a.critWon, a.critN)} b={pctText(b.critWon, b.critN)} />
        <Row label="Plus longue série de points" a={s.streak.me} b={s.streak.opp} />
      </tbody></table>

      <h2 className="mt-6 font-serif text-xl">Le service de {nm}</h2>
      <div className="mt-2 grid max-w-xl grid-cols-3 gap-2 text-center text-sm">
        {(["T", "C", "W"] as const).map((z) => (
          <div key={z} className="rounded-lg border border-line bg-white p-2"><div className="text-xs text-muted">{ZONE_LABEL[z]}</div><div className="text-lg font-semibold">{a.zones[z].n}</div><div className="text-xs">{pctText(a.zones[z].won, a.zones[z].n)} gagnés</div></div>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">Points gagnés au service : côté droit (égalité) {pctText(a.deuce.won, a.deuce.n)}, côté gauche (avantage) {pctText(a.ad.won, a.ad.n)}.</p>

      <h2 className="mt-6 font-serif text-xl">Revoir le match point par point</h2>
      <p className="text-sm text-muted">Chaque échange est rejoué en 3D, vu depuis le sol : la balle, ses rebonds et sa trajectoire qui reste dessinée.</p>
      <Replay m={m} nm={nm} onEdit={(k, f) => onUpdate({ ...m, points: m.points.map((q, j) => (j === k ? f(q) : q)), updated: new Date().toISOString() })} />

      <TacticsBlock m={m} nm={nm} />

      <ZonesBlock s={s} nm={nm} />

      <h2 className="mt-6 font-serif text-xl">Longueur des échanges</h2>
      <p className="text-sm text-muted">Moyenne {s.avgLen.toFixed(1)} balles · le plus long : {s.longest} balles.</p>
      <ul className="mt-2 grid max-w-xl gap-2">
        {s.buckets.map((x) => <li key={x.id} className="flex justify-between rounded-lg border border-line bg-white p-3 text-sm"><span>{x.label}</span><span>{x.n} points · {nm} en gagne {pctText(x.meWon, x.n)}</span></li>)}
      </ul>

      {shotIds.length > 0 && (
        <>
          <h2 className="mt-6 font-serif text-xl">Les coups (quand tu les as précisés)</h2>
          <table className="mt-2 w-full max-w-xl text-sm"><thead><tr className="text-left text-muted"><th>Coup</th><th>{nm}: gagnants / fautes</th><th>Adversaire</th></tr></thead><tbody>
            {shotIds.map((id) => <tr key={id} className="border-t border-line"><td className="py-2">{id === "?" ? "Non précisé" : shotLabel(id)}</td><td>{a.shots[id]?.w ?? 0} / {a.shots[id]?.e ?? 0}</td><td>{b.shots[id]?.w ?? 0} / {b.shots[id]?.e ?? 0}</td></tr>)}
          </tbody></table>
        </>
      )}

      {s.momentum.length > 1 && (
        <>
          <h2 className="mt-6 font-serif text-xl">Le fil du match</h2>
          <p className="text-sm text-muted">Au-dessus de la ligne : {nm} mène aux points. En dessous : l'adversaire.</p>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full max-w-xl rounded-lg border border-line bg-white" role="img" aria-label="Courbe de l'avance aux points">
            <line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke="#bbb" strokeDasharray="3 3" />
            <polyline points={pts} fill="none" stroke="#d9822b" strokeWidth="2" />
          </svg>
        </>
      )}
      <p className="mt-4 text-sm text-muted">😤 Moments d'énervement notés : {m.angry}. Par set (points gagnés) : {s.bySet.map((x, i) => `set ${i + 1} : ${x.me}-${x.opp}`).join(" · ") || "—"}.</p>
      <button className="btn-outline mt-6 min-h-11" onClick={() => window.print()}>🖨️ Imprimer ou enregistrer en PDF</button>
    </Page>
  );
}
