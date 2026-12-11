import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { AnecdoteBox, useAnec } from "./Anecdote";
import { CourtLines } from "./CourtLines";
import { fmtDay, ClubEvent } from "../clubPlan";
import { FmtStyle, Fmts, pickFmt, txt } from "./posterFmt";
import { SERIF } from "./posterFonts";
import { matchParts, RecapData, RecapFormat, RecapMatch, RECAP_SIZES } from "./RecapPoster";
import { teamParts } from "./posterCopy";

// AFFICHE « RÉSULTAT » D'UN MATCH PAR ÉQUIPES : bande de terrain (terre battue ou dur), photo de l'équipe penchée avec sa médaille,
// tableau de score, bandeau de conclusion, remerciements en pastilles. Chaque texte se réécrit en le touchant (`data-fmt`).
// Une seule rencontre est mise en avant ; les autres rencontres du week-end s'écrivent en petit dessous.
const FONT = "Archivo, ArchivoPoster, 'Arial Narrow', system-ui, sans-serif";
const GOLD = "#f2c14e", NAVY = "#0f2150", CLAY = "#c4532a", BLUE = "#2f6fb8", GREEN = "#1f8a4c";

const filled = (m: RecapMatch) => !!(m.team || m.opponent.trim() || m.us.trim() || m.them.trim());
const scored = (m: RecapMatch) => m.us.trim() !== "" && m.them.trim() !== "" && !Number.isNaN(Number(m.us)) && !Number.isNaN(Number(m.them));
const outcomeOf = (m: RecapMatch): "win" | "loss" | "draw" | "" => (!scored(m) ? "" : Number(m.us) > Number(m.them) ? "win" : Number(m.us) < Number(m.them) ? "loss" : "draw");
export const splitNames = (s: string | undefined) => (s ?? "").split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean).slice(0, 14);

export function TeamBoardPoster({ e, format, data, bg: _bg, fmt, onPick, onPanMatch, partners }: { e: ClubEvent; format: RecapFormat; data: RecapData; partners?: string[]; bg?: string; fmt?: Fmts; onPick?: (key: string) => void; onPanMatch?: (i: number, x: number, y: number) => void }) {
  void _bg;
  const { w, h } = RECAP_SIZES[format]; const sq = format === "CARRE";
  const list = data.matches.map((m, i) => ({ m, i })).filter(({ m }) => filled(m));
  const main = list.find(({ i }) => i === data.main) ?? list.find(({ m }) => scored(m)) ?? list[0];
  const m: RecapMatch = main?.m ?? { team: "", opponent: "", us: "", them: "", date: e.startDate }; const mi = main?.i ?? 0;
  const others = list.filter(({ i }) => i !== mi);
  const oc = outcomeOf(m);
  const [cat, num] = m.team ? teamParts(m.team) : [e.title.trim() || "Match par équipes", ""];
  const young = /^(gar|fil)-/.test(m.team);
  const tone = young ? BLUE : CLAY, toneHi = young ? "#3d86d0" : "#d9663a", toneLo = young ? "#245a99" : "#a8431f";
  const opp = (m.opponent.trim() || "Adversaire").toUpperCase();
  const day = fmtDay(m.date || e.startDate).replace(/^./, (c) => c.toUpperCase());
  const names = splitNames(data.names); const cap = (data.captain ?? "").trim();
  const rankWord = (data.rank ?? "").trim(); const [rank1, ...rankRest] = rankWord.split(/\s+/);
  const medalOutcome = oc === "win" ? ["VICTOIRE", `${m.us.trim()} – ${m.them.trim()}`] : oc === "loss" ? ["DÉFAITE", `${m.us.trim()} – ${m.them.trim()}`] : oc === "draw" ? ["MATCH NUL", `${m.us.trim()} – ${m.them.trim()}`] : ["", ""];
  const bannerOk = oc === "win" || (data.banner ?? "").trim() !== "";
  const bannerTitle = (data.banner ?? "").trim() || (oc === "win" ? "BELLE VICTOIRE DE L'ÉQUIPE !" : oc === "draw" ? "BEAU MATCH NUL !" : oc === "loss" ? "MERCI POUR VOTRE ENGAGEMENT !" : "");
  const anec = useAnec();

  // Même principe que les autres affiches de bilan : on mesure, puis on agrandit ou réduit le contenu pour remplir la place
  const body = useRef<HTMLDivElement>(null); const [k, setK] = useState(1);
  const g = 1 + (fmt?.tout?.size ?? 0) * 0.08;
  const sig = JSON.stringify([anec.sig, fmt, e, format, data, partners?.length ?? 0, mi, m.photo ? m.photo.length : 0]);
  useLayoutEffect(() => {
    const el = body.current; if (!el) return;
    const fit = () => el.querySelectorAll<HTMLElement>("[data-fit]").forEach((n) => { let s = 1; n.style.setProperty("--fs", "1"); while (n.scrollWidth > n.clientWidth + 1 && s > 0.35) { s -= 0.04; n.style.setProperty("--fs", s.toFixed(2)); } });
    const run = () => {
      const inner = el.firstElementChild as HTMLElement; if (!inner) return;
      const cs = getComputedStyle(el); const avail = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom); let kk = 1; inner.style.height = "auto"; inner.style.justifyContent = "flex-start";
      for (let i = 0; i < 4; i++) {
        el.style.setProperty("--k", String(kk)); fit(); const hh = inner.scrollHeight; if (hh <= 0) break;
        const next = Math.max(0.5, Math.min(1.3, kk * (avail * 0.97) / hh)); if (Math.abs(next - kk) < 0.01) { kk = next; break; } kk = next;
      }
      el.style.setProperty("--k", String(kk)); fit();
      for (let i = 0; i < 14 && inner.scrollHeight > avail && kk > 0.4; i++) { kk *= 0.96; el.style.setProperty("--k", String(kk)); fit(); }
      el.style.setProperty("--k", String(kk * g)); fit(); inner.style.height = "100%"; inner.style.justifyContent = "space-between"; setK(kk);
    };
    run();
    const fonts = (document as unknown as { fonts?: { ready?: Promise<unknown> } }).fonts; fonts?.ready?.then(run).catch(() => {});
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const p = (n: number) => `calc(${n}px * var(--k))`;
  const px = 54, logosH = partners?.length ? 92 : 0;
  const bandH = sq ? 370 : 520;
  const f0 = m.focus ?? [50, 50];
  const pan = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!onPanMatch) return;
    const el = ev.currentTarget; const rect = el.getBoundingClientRect(); const kk = rect.width / el.offsetWidth || 1; const x0 = ev.clientX, y0 = ev.clientY;
    el.setPointerCapture(ev.pointerId);
    const move = (mv: PointerEvent) => onPanMatch(mi, Math.max(0, Math.min(100, f0[0] - ((mv.clientX - x0) / kk / el.offsetWidth) * 140)), Math.max(0, Math.min(100, f0[1] - ((mv.clientY - y0) / kk / el.offsetHeight) * 140)));
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };

  const medalBg = rankWord ? `radial-gradient(circle at 35% 30%, #ffe08a, ${GOLD} 55%, #c8922a)` : oc === "loss" ? "radial-gradient(circle at 35% 30%, #e08a8a, #b91c1c 60%, #7f1212)" : oc === "draw" ? "radial-gradient(circle at 35% 30%, #aab6cc, #5e6b85 60%, #3b465c)" : "radial-gradient(circle at 35% 30%, #7be0a0, #27a05a 60%, #17703b)";
  const medalSize = sq ? 170 : 186;
  const medal = (rankWord || medalOutcome[0]) ? (
    <div style={{ width: p(medalSize), height: p(medalSize), borderRadius: "50%", background: medalBg, border: `${p(6)} solid #fff`, boxShadow: `0 ${p(10)} 0 rgba(0,0,0,.28)`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: rankWord ? NAVY : "#fff", transform: "rotate(8deg)", flexShrink: 0, textAlign: "center", lineHeight: 1 }}>
      {rankWord
        ? <><div data-fmt="medaille" style={{ fontWeight: 900, fontSize: p(sq ? 72 : 78) }}>{txt(fmt, "medaille", rank1)}</div><div data-fmt="medaille2" style={{ fontWeight: 800, fontSize: p(sq ? 17 : 19), letterSpacing: ".1em", marginTop: p(4), textTransform: "uppercase" }}>{txt(fmt, "medaille2", rankRest.join(" "))}</div></>
        : <><div data-fmt="medaille" style={{ fontWeight: 900, fontSize: p(sq ? 25 : 28), letterSpacing: ".01em" }}>{txt(fmt, "medaille", medalOutcome[0])}</div><div data-fmt="medaille2" style={{ fontWeight: 900, fontSize: p(sq ? 46 : 50), marginTop: p(6) }}>{txt(fmt, "medaille2", medalOutcome[1])}</div></>}
    </div>) : null;

  const photo = m.photo ? (
    <div style={{ position: "relative", flexShrink: 0, transform: "rotate(-1.6deg)", width: p((sq ? 560 : 800) * (m.size ?? 1)) }}>
      <div role="img" aria-label="Photo de l'équipe" onPointerDown={pan} style={{ width: "100%", height: p((sq ? 700 : 420) * (m.size ?? 1)), borderRadius: 16, overflow: "hidden", border: `${p(11)} solid #fff`, boxShadow: `0 ${p(16)} 0 rgba(0,0,0,.28)`, position: "relative", background: "#e4dccb", cursor: onPanMatch ? "grab" : undefined, touchAction: onPanMatch ? "none" : undefined, boxSizing: "border-box" }}>
        <img src={m.photo} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: `${f0[0]}% ${f0[1]}%`, transform: `scale(${m.zoom ?? 1})`, transformOrigin: `${f0[0]}% ${f0[1]}%`, pointerEvents: "none" }} />
      </div>
      {medal && <div style={{ position: "absolute", right: p(-36), bottom: p(sq ? -36 : 12), zIndex: 3 }}>{medal}</div>}
    </div>) : null;

  const board = (
    <div style={{ background: NAVY, borderRadius: 18, border: `${p(4)} solid ${GOLD}`, boxShadow: `0 ${p(10)} 0 rgba(0,0,0,.28)`, overflow: "hidden", width: "100%", color: "#fff", boxSizing: "border-box" }}>
      {([["nom1", "TC HOUDAN", m.us.trim(), "s1", true], ["nom2", opp, m.them.trim(), "s2", false]] as const).map(([nk, nv, sv, sk, us], i) => (
        <div key={nk} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: p(14), padding: `${p(sq ? 8 : 10)} ${p(26)}`, borderTop: i ? "1px solid rgba(255,255,255,.18)" : "none" }}>
          <div data-fmt={nk} data-fit style={{ fontWeight: 900, fontSize: `calc(${p(sq ? 30 : 32)} * var(--fs, 1))`, letterSpacing: ".07em", whiteSpace: "nowrap", overflow: "hidden", minWidth: 0, flex: 1, color: us ? "#fff" : "rgba(255,255,255,.82)" }}>{txt(fmt, nk, nv)}</div>
          <div data-fmt={sk} style={{ fontWeight: 900, fontSize: p(sq ? 58 : 64), lineHeight: 1, color: GOLD }}>{txt(fmt, sk, sv || "–")}</div>
        </div>))}
      <div data-fmt="date" style={{ background: "rgba(255,255,255,.1)", textAlign: "center", fontWeight: 700, fontSize: p(sq ? 19 : 20), letterSpacing: ".08em", padding: `${p(6)} 0`, textTransform: "uppercase" }}>{txt(fmt, "date", day)}</div>
    </div>);

  const ribbon = bannerTitle ? (
    <div style={{ background: bannerOk ? "linear-gradient(180deg,#27a05a,#1b7a43)" : "linear-gradient(180deg,#6f7fa0,#51607e)", color: "#fff", textAlign: "center", padding: `${p(14)} ${p(24)}`, borderRadius: 8, boxShadow: `0 ${p(8)} 0 rgba(0,0,0,.3)`, border: "2px solid rgba(255,255,255,.55)", width: "100%", boxSizing: "border-box" }}>
      <div data-fmt="bandeau" data-fit style={{ fontWeight: 900, fontSize: `calc(${p(sq ? 29 : 36)} * var(--fs, 1))`, letterSpacing: ".02em", whiteSpace: "nowrap", overflow: "hidden" }}>{txt(fmt, "bandeau", bannerTitle)}</div>
      {((data.bannerSub ?? "").trim() !== "" || txt(fmt, "bandeau2", "x") !== "x") && <div data-fmt="bandeau2" style={{ fontWeight: 700, fontSize: p(sq ? 21 : 24), marginTop: p(4), opacity: 0.96 }}>{txt(fmt, "bandeau2", (data.bannerSub ?? "").trim())}</div>}
    </div>) : null;

  const chip: CSSProperties = { background: "rgba(255,255,255,.14)", border: "2px solid rgba(255,255,255,.55)", fontWeight: 900, fontSize: p(sq ? 31 : 40), padding: `${p(6)} ${p(26)}`, borderRadius: 60, whiteSpace: "nowrap" };
  const star = <svg width="1em" height="1em" viewBox="0 0 24 24" style={{ flexShrink: 0 }}><path d="M12 1l2.8 7.2L22 9l-5.6 4.8L18 21l-6-3.8L6 21l1.6-7.2L2 9l7.2-.8z" fill={NAVY} /></svg>;
  const bravo = txt(fmt, "bravo", data.message.trim());
  const thanks = (
    <div style={{ textAlign: "center", width: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: p(16) }}>
        <div style={{ height: 2, width: p(56), background: GOLD, opacity: 0.7 }} />
        <div data-fmt="merci" style={{ fontFamily: SERIF, fontStyle: "italic", fontWeight: 700, fontSize: p(sq ? 70 : 78), color: GOLD, lineHeight: 1, whiteSpace: "nowrap" }}>{txt(fmt, "merci", "Merci à toute l'équipe")}</div>
        <div style={{ height: 2, width: p(56), background: GOLD, opacity: 0.7 }} />
      </div>
      {(cap || names.length > 0) && <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: p(10), marginTop: p(14) }}>
        {cap && <div data-fmt="cap" style={{ ...chip, background: GOLD, border: `2px solid ${GOLD}`, color: NAVY, display: "flex", alignItems: "center", gap: p(10) }}>{star}<span>{txt(fmt, "cap", `${cap} · capitaine`)}</span></div>}
        {names.map((n, i) => <div key={i} data-fmt={`nm-${i}`} style={chip}>{txt(fmt, `nm-${i}`, n)}</div>)}
      </div>}
      {bravo && <div data-fmt="bravo" style={{ fontWeight: 600, fontSize: p(sq ? 21 : 24), marginTop: p(14), opacity: 0.95, overflowWrap: "break-word", whiteSpace: "pre-line" }}>{bravo}</div>}
    </div>);

  const small = others.length > 0 && (
    <div style={{ width: "100%", display: "grid", gap: p(6), background: "rgba(255,255,255,.08)", borderRadius: 14, padding: `${p(10)} ${p(18)}`, boxSizing: "border-box" }}>
      <div data-fmt="autres" style={{ fontWeight: 900, fontSize: p(16), letterSpacing: ".18em", color: GOLD }}>{txt(fmt, "autres", "AUSSI CE WEEK-END")}</div>
      {others.map(({ m: o, i }) => { const [c, n] = o.team ? teamParts(o.team) : ["Rencontre", ""]; const [a, v, b] = matchParts(o); const dflt = `${c}${n ? ` · ${n}` : ""} : ${a} ${v} ${b}${scored(o) ? `  ${o.us.trim()}/${o.them.trim()}` : ""}`; return <div key={i} data-fmt={`ot-${i}`} style={{ fontWeight: 700, fontSize: p(sq ? 21 : 23), lineHeight: 1.2 }}>{txt(fmt, `ot-${i}`, dflt)}</div>; })}
    </div>);

  const header = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", flexShrink: 0, width: "100%", minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: p(16) }}>
        <span aria-hidden style={{ display: "inline-block", width: p(sq ? 104 : 118), height: p(sq ? 104 : 118), background: "#fff", WebkitMask: "url(/logo-tch.png) center / contain no-repeat", mask: "url(/logo-tch.png) center / contain no-repeat" }} />
        <div style={{ textAlign: "left" }}>
          <div data-fmt="entete" style={{ fontWeight: 900, fontSize: p(sq ? 27 : 29), letterSpacing: ".22em", whiteSpace: "nowrap" }}>{txt(fmt, "entete", "TENNIS CLUB HOUDAN")}</div>
          <div data-fmt="type" style={{ fontWeight: 700, fontSize: p(sq ? 20 : 22), letterSpacing: ".18em", opacity: 0.92, whiteSpace: "nowrap" }}>{txt(fmt, "type", "MATCH PAR ÉQUIPES")}</div>
        </div>
      </div>
      {data.headline.trim() && <div data-fmt="surtitre" style={{ marginTop: p(8), fontWeight: 900, fontSize: p(22), letterSpacing: ".2em", color: GOLD }}>{txt(fmt, "surtitre", data.headline.trim()).toUpperCase()}</div>}
      <div data-fmt="titre" role="heading" aria-level={1} data-fit style={{ fontWeight: 900, fontSize: `calc(${p(sq ? 84 : 98)} * var(--fs, 1))`, lineHeight: 1, marginTop: p(sq ? 6 : 12), textShadow: `0 ${p(6)} 0 rgba(0,0,0,.25)`, whiteSpace: "nowrap", maxWidth: "100%", overflow: "hidden" }}>{txt(fmt, "titre", cat)}</div>
      {num && <div data-fmt="equipe" style={{ fontWeight: 800, fontSize: p(sq ? 32 : 36), marginTop: p(6), color: GOLD, letterSpacing: ".1em", textTransform: "uppercase" }}>{txt(fmt, "equipe", num)}</div>}
    </div>);

  const middle = sq
    ? (<div style={{ display: "flex", gap: p(48), alignItems: "center", width: "100%", justifyContent: "center", flexShrink: 0 }}>
        {photo ?? (medal && <div style={{ flexShrink: 0 }}>{medal}</div>)}
        <div style={{ display: "flex", flexDirection: "column", gap: p(24), flex: 1, minWidth: 0 }}>{board}{ribbon}{small}</div>
      </div>)
    : (<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: p(24), width: "100%", flexShrink: 0 }}>
        {photo ?? (medal && <div style={{ display: "flex", justifyContent: "center" }}>{medal}</div>)}
        {board}{ribbon}{small}
      </div>);

  return (
    <div onClick={(ev) => pickFmt(ev, onPick)} style={{ position: "relative", width: w, height: h, overflow: "hidden", fontFamily: FONT, fontVariantNumeric: "lining-nums", lineHeight: 1.25, color: "#fff", background: `linear-gradient(175deg,#16306e 0%,${NAVY} 60%,#091433 100%)`, WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
      <FmtStyle fmts={fmt} />
      <div aria-hidden style={{ position: "absolute", left: 0, right: 0, top: 0, height: bandH, background: `linear-gradient(180deg,${toneHi},${tone} 70%,${toneLo})` }} />
      <div aria-hidden style={{ position: "absolute", left: 0, right: 0, top: bandH - 6, height: 6, background: "#fff", opacity: 0.85 }} />
      <svg aria-hidden style={{ position: "absolute", left: 0, top: 0 }} width={w} height={bandH} stroke="#fff" strokeOpacity={young ? 0.3 : 0.2} strokeWidth="4" fill="none"><CourtLines cx={w / 2} y={bandH * 0.1} h={bandH * 0.8} /></svg>
      <div ref={body} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: logosH, padding: `${sq ? 30 : 38}px ${px}px ${sq ? 28 : 34}px`, ["--k" as string]: k * g }}>
        <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", gap: p(14) }}>
          {header}
          {middle}
          {thanks}
          {anec.sig !== "" && <AnecdoteBox fmt={fmt} scale={sq ? 0.8 : 1} />}
        </div>
      </div>
      {logosH > 0 && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: logosH, background: "#fff", borderTop: `3px solid ${GOLD}`, display: "flex", alignItems: "center", gap: 18, padding: `0 ${px}px`, color: NAVY }}>
          <div data-fmt="partenaires" style={{ flex: "0 0 auto", fontSize: 13, fontWeight: 900, letterSpacing: "0.2em", color: tone, lineHeight: 1.3 }}>MERCI À<br />NOS PARTENAIRES</div>
          <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-around", gap: 14, height: logosH - 28 }}>
            {(partners ?? []).map((l, i) => <img key={i} src={l} alt="" style={{ flex: "1 1 0", minWidth: 0, maxWidth: 170, height: "100%", objectFit: "contain" }} />)}
          </div>
        </div>)}
    </div>
  );
}
