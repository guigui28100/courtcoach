import { useLayoutEffect, useRef, useState } from "react";
import { AnecdoteBox, useAnec } from "./Anecdote";
import { CourtLines } from "./CourtLines";
import { ClubEvent, fmtRange, titleOf, tourInfo } from "../clubPlan";
import { FmtStyle, Fmts, pickFmt, txt } from "./posterFmt";
import { SERIF } from "./posterFonts";
import { RecapData, RecapFormat, RECAP_SIZES } from "./RecapPoster";

// AFFICHE « RÉSULTAT D'UN TOURNOI » (TMC ou open) : la photo du vainqueur, le score de la finale, le finaliste et un mot de remerciement.
// Deux habillages : « jeunes » (bleu nuit, jaune tennis, rose) et « adultes » (encre, ivoire, or, titres à empattements).
// Chaque texte se réécrit en le touchant (`data-fmt`). Prénoms seulement pour les enfants.
const FONT = "Archivo, ArchivoPoster, 'Arial Narrow', system-ui, sans-serif";
export type TmcLook = "jeunes" | "adultes";
export type TmcData = { look?: TmcLook; winner: string; rank: string; sets: string; note: string; finalist: string; finalistNote: string };
export const emptyTmc = (): TmcData => ({ winner: "", rank: "", sets: "", note: "", finalist: "", finalistNote: "" });
// Par défaut : jeunes si le détail du tournoi commence par « Jeunes » (ou cite garçons / filles / ans), adultes sinon
export const lookOf = (e: ClubEvent, d?: TmcData): TmcLook => d?.look ?? (/^jeunes|gar[cç]ons|filles|\d+\/\d+\s*ans/i.test(`${e.audience ?? ""} ${e.title}`) ? "jeunes" : "adultes");
export const splitSets = (s: string) => s.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 5);

export function TmcBoardPoster({ e, format, data, fmt, onPick, onPan, partners }: { e: ClubEvent; format: RecapFormat; data: RecapData; partners?: string[]; bg?: string; fmt?: Fmts; onPick?: (key: string) => void; onPan?: (i: number, x: number, y: number) => void }) {
  const { w, h } = RECAP_SIZES[format]; const sq = format === "CARRE";
  const t = data.tmc ?? emptyTmc(); const look = lookOf(e, t); const kid = look === "jeunes";
  const info = tourInfo(e);
  const C = kid
    ? { bg: "linear-gradient(160deg,#1a2bd6 0%,#0a0f2c 55%,#050818 100%)", acc: "#c6f432", sec: "#ff3d81", ink: "#0a0f2c", cream: "#fff" }
    : { bg: "linear-gradient(165deg,#1b2744 0%,#0d1426 60%,#070b17 100%)", acc: "#d8b56a", sec: "#d8b56a", ink: "#0d1426", cream: "#f6f0e2" };
  const sets = splitSets(t.sets); const winner = t.winner.trim(); const photo = data.photos[0];
  const f0 = data.focus?.[0] ?? [50, 50]; const z = data.zoom?.[0] ?? 1;
  const name = titleOf(e); const day = fmtRange(e.startDate, e.endDate).replace(/^./, (c) => c.toUpperCase());
  const bannerText = data.message.trim(); const bannerTitle = (data.banner ?? "").trim() || (bannerText ? "Merci à tous !" : "");
  const anec = useAnec();
  const body = useRef<HTMLDivElement>(null); const [k, setK] = useState(1);
  const g = 1 + (fmt?.tout?.size ?? 0) * 0.08;
  const sig = JSON.stringify([anec.sig, fmt, e, format, data, partners?.length ?? 0, photo ? photo.length : 0]);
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
  const px = 56, logosH = partners?.length ? 92 : 0;
  const ser = kid ? FONT : SERIF; // adultes : titres à empattements

  const pan = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!onPan) return;
    const el = ev.currentTarget; const rect = el.getBoundingClientRect(); const kk = rect.width / el.offsetWidth || 1; const x0 = ev.clientX, y0 = ev.clientY;
    el.setPointerCapture(ev.pointerId);
    const move = (mv: PointerEvent) => onPan(0, Math.max(0, Math.min(100, f0[0] - ((mv.clientX - x0) / kk / el.offsetWidth) * 140)), Math.max(0, Math.min(100, f0[1] - ((mv.clientY - y0) / kk / el.offsetHeight) * 140)));
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };

  const logo = (s: number) => (
    <div aria-hidden style={{ flexShrink: 0, width: p(s), height: p(s), borderRadius: "50%", background: kid ? C.acc : C.cream, border: `${p(s * 0.05)} solid ${kid ? "#fff" : C.acc}`, boxShadow: "0 8px 0 rgba(0,0,0,.35)", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: "84%", height: "84%", background: C.ink, WebkitMask: "url(/logo-tch.png) center / contain no-repeat", mask: "url(/logo-tch.png) center / contain no-repeat" }} />
    </div>);
  const header = (
    <div style={{ display: "flex", alignItems: "center", gap: p(24), width: "100%", flexShrink: 0 }}>
      {logo(sq ? 124 : 160)}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div data-fmt="entete" style={{ fontWeight: 900, fontSize: p(sq ? 22 : 28), letterSpacing: ".24em", whiteSpace: "nowrap" }}>{txt(fmt, "entete", "TENNIS CLUB HOUDAN")}</div>
        {data.headline.trim() && <div data-fmt="surtitre" style={{ marginTop: p(4), fontWeight: 900, fontSize: p(18), letterSpacing: ".2em", color: C.acc }}>{txt(fmt, "surtitre", data.headline.trim()).toUpperCase()}</div>}
        {kid
          ? <div data-fmt="titre" role="heading" aria-level={1} data-fit style={{ display: "inline-block", maxWidth: "100%", boxSizing: "border-box", overflow: "hidden", whiteSpace: "nowrap", marginTop: p(6), background: C.acc, color: C.ink, fontWeight: 900, fontSize: `calc(${p(sq ? 20 : 26)} * var(--fs, 1))`, padding: `${p(4)} ${p(18)}`, borderRadius: 40 }}>{txt(fmt, "titre", name.toUpperCase())}</div>
          : <div data-fmt="titre" role="heading" aria-level={1} data-fit style={{ fontFamily: SERIF, fontWeight: 700, fontSize: `calc(${p(sq ? 44 : 56)} * var(--fs, 1))`, lineHeight: 1.05, color: C.acc, marginTop: p(4), whiteSpace: "nowrap", overflow: "hidden" }}>{txt(fmt, "titre", name)}</div>}
        <div data-fmt="date" data-fit style={{ fontWeight: 800, fontSize: `calc(${p(sq ? 18 : 24)} * var(--fs, 1))`, marginTop: p(6), whiteSpace: "nowrap", overflow: "hidden" }}>{txt(fmt, "date", kid ? `📅 ${day}` : day)}</div>
      </div>
    </div>);

  const pw = sq ? 380 : 480, ph = sq ? 470 : 630;
  const photoEl = photo ? (
    <div style={{ position: "relative", flexShrink: 0, width: p(pw), height: p(ph), transform: kid ? "rotate(-3deg)" : undefined }}>
      <div aria-hidden style={{ position: "absolute", inset: 0, transform: "translate(14px,14px)", background: kid ? C.sec : "transparent", border: kid ? "none" : `2px solid ${C.acc}`, borderRadius: kid ? 26 : 0 }} />
      <div role="img" aria-label="Photo du vainqueur" onPointerDown={pan} style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: kid ? 26 : 0, border: `${kid ? 9 : 8}px solid ${kid ? C.acc : C.cream}`, boxSizing: "border-box", cursor: onPan ? "grab" : undefined, touchAction: onPan ? "none" : undefined, background: "#334" }}>
        <img src={photo} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: `${f0[0]}% ${f0[1]}%`, transform: `scale(${z})`, transformOrigin: `${f0[0]}% ${f0[1]}%`, pointerEvents: "none" }} />
      </div>
      <div data-fmt="champion" style={{ position: "absolute", top: -22, left: -26, background: kid ? C.sec : C.acc, color: kid ? "#fff" : C.ink, fontWeight: 900, fontSize: p(sq ? 26 : 32), padding: `${p(8)} ${p(22)}`, borderRadius: kid ? 14 : 0, transform: kid ? "rotate(-6deg)" : undefined, boxShadow: "0 6px 0 rgba(0,0,0,.35)", letterSpacing: kid ? ".04em" : ".16em", whiteSpace: "nowrap" }}>{txt(fmt, "champion", kid ? "🏆 CHAMPION" : "CHAMPION")}</div>
    </div>) : null;

  const tile = (v: string, i: number) => {
    const hi = kid && sets.length >= 3 && i === sets.length - 1;
    return (
      <div key={i} data-fmt={`set-${i}`} style={{ flex: 1, minWidth: 0, background: hi ? C.acc : "rgba(255,255,255,.1)", color: hi ? C.ink : "#fff", border: kid ? `3px solid ${hi ? C.acc : "rgba(255,255,255,.5)"}` : `2px solid ${C.acc}`, borderRadius: kid ? 16 : 6, padding: `${p(sq ? 8 : 14)} ${p(2)}`, textAlign: "center", transform: kid ? "skewX(-6deg)" : undefined }}>
        <div style={{ fontFamily: ser, fontWeight: kid ? 900 : 700, fontSize: p((sq ? 50 : 64) * (sets.length > 3 ? 0.78 : 1) * (photo && sets.length >= 3 ? 0.6 : 1)), lineHeight: 1, whiteSpace: "nowrap" }}>{txt(fmt, `set-${i}`, v)}</div>
        <div style={{ fontWeight: 800, fontSize: p(sq ? 13 : 16), letterSpacing: ".08em", marginTop: p(4), opacity: 0.85, whiteSpace: "nowrap", color: kid ? undefined : C.acc, textTransform: "uppercase" }}>{i + 1 === 1 ? "1er set" : `${i + 1}e set`}</div>
      </div>);
  };
  const winnerBlock = (
    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: p(sq ? 12 : 20), width: photo ? undefined : "100%" }}>
      <div>
        {kid
          ? <div data-fmt="vainqueur" style={{ display: "inline-block", background: "#2b59ff", color: "#fff", fontWeight: 900, fontSize: p(sq ? 18 : 19), letterSpacing: ".12em", padding: `${p(6)} ${p(16)}`, borderRadius: 10, transform: "skewX(-8deg)", whiteSpace: "nowrap" }}>{txt(fmt, "vainqueur", info?.type === "TMC" ? "VAINQUEUR DU TMC" : "VAINQUEUR DU TOURNOI")}</div>
          : <div data-fmt="vainqueur" style={{ fontWeight: 800, fontSize: p(sq ? 18 : 20), letterSpacing: ".3em", color: C.acc }}>{txt(fmt, "vainqueur", "VAINQUEUR DU TOURNOI")}</div>}
        <div data-fmt="nom" data-fit style={{ fontFamily: ser, fontWeight: kid ? 900 : 700, fontSize: `calc(${p(sq ? 66 : 68)} * var(--fs, 1))`, whiteSpace: "nowrap", overflow: "hidden", lineHeight: 1, color: kid ? C.acc : C.cream, textTransform: kid ? "uppercase" : undefined, marginTop: p(10), textShadow: kid ? "0 6px 0 rgba(0,0,0,.35)" : undefined }}>{txt(fmt, "nom", winner || "Le vainqueur")}</div>
        {t.rank.trim() && <div data-fmt="classe" style={{ fontFamily: kid ? FONT : SERIF, fontStyle: kid ? undefined : "italic", fontWeight: kid ? 800 : 600, fontSize: p(sq ? 26 : 30), color: kid ? "#fff" : C.acc, marginTop: p(6) }}>{txt(fmt, "classe", kid ? t.rank.trim() : `classé ${t.rank.trim()}`)}</div>}
      </div>
      {sets.length > 0 && (
        <div style={{ borderTop: kid ? undefined : `2px solid ${C.acc}`, background: kid ? "rgba(255,255,255,.08)" : undefined, borderRadius: kid ? 20 : 0, border: kid ? "2px solid rgba(255,255,255,.25)" : undefined, padding: kid ? `${p(sq ? 10 : 16)} ${p(18)}` : `${p(sq ? 10 : 16)} 0 0` }}>
          <div data-fmt="finale" style={{ fontWeight: 900, fontSize: p(sq ? 17 : 19), letterSpacing: ".24em", color: C.acc, marginBottom: p(8) }}>{txt(fmt, "finale", "LA FINALE")}</div>
          <div style={{ display: "flex", gap: p(12) }}>{sets.map(tile)}</div>
          {t.note.trim() && <div data-fmt="note" style={{ fontFamily: kid ? FONT : SERIF, fontStyle: kid ? undefined : "italic", fontWeight: kid ? 800 : 600, fontSize: p(sq ? 20 : 25), marginTop: p(10), textAlign: "center", overflowWrap: "break-word" }}>{txt(fmt, "note", t.note.trim())}</div>}
        </div>)}
    </div>);

  const finalist = t.finalist.trim() ? (
    <div style={{ display: "flex", alignItems: "center", gap: p(18), background: kid ? "#fff" : C.cream, color: C.ink, borderRadius: kid ? 22 : 0, borderLeft: kid ? undefined : `10px solid ${C.acc}`, padding: `${p(sq ? 10 : 16)} ${p(26)}`, boxShadow: "0 8px 0 rgba(0,0,0,.35)", width: "100%", boxSizing: "border-box", flexShrink: 0 }}>
      <div aria-hidden style={{ flexShrink: 0, width: p(sq ? 64 : 86), height: p(sq ? 64 : 86), borderRadius: "50%", background: "radial-gradient(circle at 35% 30%, #f1f3f8, #b9c0d0 60%, #8a93a8)", border: `5px solid ${C.ink}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: p(sq ? 32 : 42) }}>🥈</div>
      <div style={{ minWidth: 0 }}>
        <div data-fmt="finaliste" style={{ fontWeight: 900, fontSize: p(sq ? 16 : 20), letterSpacing: ".2em", color: kid ? C.sec : "#8a6a1f" }}>{txt(fmt, "finaliste", "FINALISTE")}</div>
        <div data-fmt="finaliste-nom" style={{ fontFamily: ser, fontWeight: kid ? 900 : 700, fontSize: p(sq ? 32 : 44), lineHeight: 1.05 }}>{txt(fmt, "finaliste-nom", t.finalist.trim())}</div>
        {t.finalistNote.trim() && <div data-fmt="finaliste-mot" style={{ fontWeight: 700, fontSize: p(sq ? 18 : 22), lineHeight: 1.25, marginTop: p(2) }}>{txt(fmt, "finaliste-mot", t.finalistNote.trim())}</div>}
      </div>
    </div>) : null;

  const thanks = bannerText || bannerTitle ? (
    <div style={{ display: "flex", alignItems: "center", gap: p(20), background: kid ? "linear-gradient(90deg,#ff3d81,#ff7a45)" : "rgba(216,181,106,.12)", border: kid ? undefined : `2px solid ${C.acc}`, color: "#fff", borderRadius: kid ? 22 : 0, padding: `${p(sq ? 10 : 18)} ${p(26)}`, boxShadow: kid ? "0 8px 0 rgba(0,0,0,.35)" : undefined, width: "100%", boxSizing: "border-box", flexShrink: 0 }}>
      {kid ? <div aria-hidden style={{ flexShrink: 0, fontSize: p(sq ? 44 : 58), lineHeight: 1 }}>👏</div> : <div data-fmt="merci" style={{ flexShrink: 0, fontFamily: SERIF, fontStyle: "italic", fontWeight: 700, fontSize: p(sq ? 50 : 66), color: C.acc, lineHeight: 1 }}>{txt(fmt, "merci", bannerTitle.replace(/\s*à tous\s*!?$/i, "") || "Merci")}</div>}
      <div style={{ minWidth: 0 }}>
        {kid && <div data-fmt="merci" style={{ fontWeight: 900, fontSize: p(sq ? 28 : 36), lineHeight: 1.05, textShadow: "0 3px 0 rgba(0,0,0,.2)" }}>{txt(fmt, "merci", bannerTitle)}</div>}
        {bannerText && <div data-fmt="mot" style={{ fontWeight: kid ? 700 : 600, fontSize: p(sq ? 19 : 24), lineHeight: 1.3, marginTop: kid ? p(4) : 0, overflowWrap: "break-word", whiteSpace: "pre-line" }}>{txt(fmt, "mot", bannerText)}</div>}
      </div>
    </div>) : null;

  return (
    <div onClick={(ev) => pickFmt(ev, onPick)} style={{ position: "relative", width: w, height: h, overflow: "hidden", fontFamily: FONT, fontVariantNumeric: "lining-nums", lineHeight: 1.25, color: kid ? "#fff" : C.cream, background: C.bg }}>
      <FmtStyle fmts={fmt} />
      {kid ? (
        <svg aria-hidden style={{ position: "absolute", inset: 0 }} width={w} height={h}>
          <polygon points={`0,${h * 0.3} ${w},${h * 0.12} ${w},${h * 0.2} 0,${h * 0.38}`} fill={C.acc} opacity=".14" />
          <polygon points={`0,${h * 0.72} ${w},${h * 0.58} ${w},${h * 0.64} 0,${h * 0.78}`} fill={C.sec} opacity=".18" />
        </svg>
      ) : (
        <svg aria-hidden style={{ position: "absolute", inset: 0 }} width={w} height={h} stroke={C.acc} strokeOpacity=".16" strokeWidth="3" fill="none"><CourtLines cx={w * 0.62} y={h * 0.1} h={h * 0.55} /></svg>
      )}
      <div ref={body} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: logosH, padding: `${sq ? 22 : 32}px ${px}px ${sq ? 30 : 40}px`, ["--k" as string]: k * g }}>
        <div style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", gap: p(14) }}>
          {header}
          <div style={{ display: "flex", gap: p(sq ? 40 : 46), alignItems: "center", width: "100%", flexShrink: 0 }}>{photoEl}{winnerBlock}</div>
          {finalist}
          {thanks}
          {anec.sig !== "" && <AnecdoteBox fmt={fmt} scale={sq ? 0.8 : 1} />}
        </div>
      </div>
      {logosH > 0 && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: logosH, background: "#fff", borderTop: `3px solid ${C.acc}`, display: "flex", alignItems: "center", gap: 18, padding: `0 ${px}px`, color: C.ink }}>
          <div data-fmt="partenaires" style={{ flex: "0 0 auto", fontSize: 13, fontWeight: 900, letterSpacing: "0.2em", lineHeight: 1.3 }}>MERCI À<br />NOS PARTENAIRES</div>
          <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-around", gap: 14, height: logosH - 28 }}>
            {(partners ?? []).map((l, i) => <img key={i} src={l} alt="" style={{ flex: "1 1 0", minWidth: 0, maxWidth: 170, height: "100%", objectFit: "contain" }} />)}
          </div>
        </div>)}
    </div>
  );
}
