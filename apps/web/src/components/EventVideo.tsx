import { useEffect, useMemo, useRef, useState } from "react";
import { ClubEvent, colorOf, fmtRange, kindOf, opponentOf, teamLabel, titleOf, venueOf } from "../clubPlan";
import { courtGeometry } from "./CourtLines";
import { photoFromFile } from "./RecapPoster";

// Vidéo d'un événement du planning, fabriquée DANS le navigateur (dessin + enregistrement) : rien n'est envoyé sur Internet.
const W = 1080, H = 1920;
const INK = "#070b18", LIME = "#d7f23c", GOLD = "#e0bb6a", WHITE = "#ffffff";
const BG_PHOTOS = ["fond-bulle", "fond-terres", "fond-nuit", "fond-neige", "fond-balles-terre"];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const easeIO = (x: number) => { const t = clamp(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const popf = (x: number) => { const c = 1.70158, t = clamp(x) - 1; return clamp(1 + (c + 1) * t * t * t + c * t * t); };

type Mode = "annonce" | "resultat";
interface VData {
  mode: Mode; title: string; kicker: string; dateText: string; hook: string; hookSub: string;
  infos: { k: string; v: string }[]; cta: string; ctaSub: string;
  club: string; us: string; them: string; names: string; thanks: string;
  venue: string; winner: string; winnerRank: string; finalScore: string; finalist: string; teamName: string;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const HOOKS: Record<string, [string, string]> = {
  TOURNOI: ["Les raquettes\nsont prêtes.", "Venez encourager les joueurs !"],
  EQUIPES: ["Venez\nencourager\nnos équipes !", "Chaque point compte."],
  STAGE_ENFANTS: ["Envie de\nprogresser ?", "Rejoins-nous au club !"],
  STAGE_ADULTES: ["Envie de\nprogresser ?", "Rejoignez-nous au club !"],
  ANIMATION: ["Une journée\nà ne pas\nmanquer.", "Ambiance garantie au club !"],
  FETE: ["On fait\nla fête !", "Venez nombreux."],
  FETE_ECOLE: ["La fête de\nl'école de tennis.", "Une journée pour tous les petits."],
  INSCRIPTIONS: ["Les inscriptions\nsont ouvertes.", "Rejoignez le club !"],
};
function defaults(e: ClubEvent): VData {
  const k = kindOf(e.kind);
  const h = HOOKS[e.kind] ?? ["Rendez-vous\nau club !", "Tennis Club Houdan"];
  const clean = (s?: string) => (s ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 2).join(" · ");
  const when = cap(fmtRange(e.startDate, e.endDate));
  const infos: { k: string; v: string }[] = [{ k: "QUAND", v: when }];
  const courts = e.courts.length ? (e.courts.length === 1 ? `Court ${e.courts[0]}` : `Courts ${e.courts.join(", ")}`) : "";
  const venue = venueOf(e) === "home" ? "À domicile" : venueOf(e) === "away" ? "En déplacement" : "";
  if (e.kind === "EQUIPES") {
    if (clean(e.time)) infos.push({ k: "HEURE", v: clean(e.time) });
    if (opponentOf(e)) infos.push({ k: "CONTRE", v: opponentOf(e) });
    if (venue || courts) infos.push({ k: "OÙ", v: [venue, venue === "À domicile" ? courts : ""].filter(Boolean).join(" · ") });
  } else if (e.kind === "TOURNOI") {
    if (e.audience) infos.push({ k: "CATÉGORIE", v: e.audience.replace(/^(Jeunes|Messieurs \(adultes\)|Dames \(adultes\)) · /, "") });
    if (e.place) infos.push({ k: "SURFACE", v: e.place });
    if (clean(e.time)) infos.push({ k: "MATCHS", v: clean(e.time) });
    if (e.signup) infos.push({ k: "FINALE", v: e.signup.split("\n")[0].trim() });
    const f = e.formulas?.[0]; if (f && (f.price || f.priceMember)) infos.push({ k: "INSCRIPTION", v: [f.priceMember && `Adhérent ${f.priceMember}`, f.price && `Non adhérent ${f.price}`].filter(Boolean).join(" · ") });
  } else {
    if (clean(e.time)) infos.push({ k: "HORAIRES", v: clean(e.time) });
    if (e.place) infos.push({ k: "OÙ", v: e.place });
    if (e.audience) infos.push({ k: "POUR QUI", v: e.audience });
    const f = e.formulas?.[0];
    if (f && (f.price || f.priceMember)) infos.push({ k: "TARIF", v: `${f.label ? f.label + " · " : ""}${f.price || f.priceMember}` });
  }
  const past = e.endDate < new Date().toISOString().slice(0, 10);
  return {
    mode: past ? "resultat" : "annonce",
    title: titleOf(e), kicker: e.kind === "EQUIPES" ? "MATCH PAR ÉQUIPES" : k.label.toUpperCase(),
    dateText: cap(fmtRange(e.startDate, e.endDate)).toUpperCase(),
    hook: h[0], hookSub: h[1], infos,
    cta: "Venez nombreux !", ctaSub: (e.signup ?? "").split("\n")[0].trim(),
    club: opponentOf(e), us: "", them: "", names: "", thanks: e.kind === "TOURNOI" ? "Merci à tous les participants." : "Merci pour votre engagement.",
    venue, winner: "", winnerRank: "", finalScore: "", finalist: "", teamName: e.kind === "EQUIPES" ? e.teams.map(teamLabel).join(" + ") : "",
  };
}

// ---------- dessin ----------
type Ctx = CanvasRenderingContext2D;
interface Assets { logo: HTMLCanvasElement | null; bgs: HTMLImageElement[]; photo: HTMLImageElement | null }
function loadImg(src: string): Promise<HTMLImageElement> { return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(i); i.src = src; }); }

function setFont(c: Ctx, px: number, spacing = 0) { c.font = `900 ${px}px "DM Sans", "Archivo", sans-serif`; (c as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`; }
function fit(c: Ctx, s: string, px: number, maxW: number, spacing = 0) { let p = px; setFont(c, p, spacing); while (p > 18 && c.measureText(s).width > maxW) { p -= 2; setFont(c, p, spacing); } return p; }
function wrap(c: Ctx, text: string, px: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = ""; setFont(c, px);
    for (const w of para.split(/\s+/).filter(Boolean)) { const t = line ? line + " " + w : w; if (c.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
  }
  return out;
}
interface TOpt { px?: number; color?: string; skew?: boolean; glitch?: number; spacing?: number; maxW?: number; alpha?: number; upper?: boolean; shadow?: boolean }
function text(c: Ctx, s: string, x: number, y: number, o: TOpt = {}) {
  const str = o.upper ? s.toUpperCase() : s; if (!str) return 0;
  const px = fit(c, str, o.px ?? 60, o.maxW ?? 900, o.spacing ?? 0);
  c.save(); c.globalAlpha = o.alpha ?? 1; c.textAlign = "center"; c.textBaseline = "middle";
  c.translate(x, y); if (o.skew) c.transform(1, 0, -0.14, 1, 0, 0);
  if (o.glitch && o.glitch > 0) { const g = o.glitch * 16; c.fillStyle = "rgba(255,40,90,.85)"; c.fillText(str, g, 0); c.fillStyle = "rgba(40,220,255,.85)"; c.fillText(str, -g, 0); }
  else if (o.shadow !== false) { c.fillStyle = "rgba(0,0,0,.35)"; c.fillText(str, 0, 7); }
  c.fillStyle = o.color ?? WHITE; c.fillText(str, 0, 0); c.restore();
  return px;
}
function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function badge(c: Ctx, a: Assets, cx: number, cy: number, s: number) {
  c.save(); c.beginPath(); c.arc(cx, cy, s / 2, 0, Math.PI * 2); c.fillStyle = "#f6f0e2"; c.fill(); c.lineWidth = s * 0.045; c.strokeStyle = GOLD; c.stroke();
  if (a.logo) c.drawImage(a.logo, cx - s * 0.42, cy - s * 0.42, s * 0.84, s * 0.84); c.restore();
}
function cover(c: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number, zoom = 1, fx = 0.5, fy = 0.5) {
  if (!img.naturalWidth) return; const k = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom; const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.drawImage(img, x - (iw - w) * fx, y - (ih - h) * fy, iw, ih); c.restore();
}

interface Scene { kind: string; d: number }
function scenesOf(v: VData, hasPhoto: boolean, kind: string): Scene[] {
  if (v.mode === "annonce") return [{ kind: "intro", d: 6 }, { kind: "hook", d: 5.5 }, ...(v.infos.length ? [{ kind: "infos", d: 6 }] : []), { kind: "cta", d: 4.5 }, { kind: "end", d: 4 }];
  const names = v.names.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  const bravo = names.length ? [{ kind: "names", d: 5 + names.length * 0.4 }] : [];
  if (kind === "TOURNOI") return [{ kind: "intro", d: 6 }, ...(v.winner ? [{ kind: "winner", d: 7 }] : []), ...(hasPhoto ? [{ kind: "photo", d: 6 }] : []), ...bravo, { kind: "merci", d: 4.5 }, { kind: "end", d: 4 }];
  if (kind === "EQUIPES") return [{ kind: "intro", d: 6 }, ...(hasPhoto ? [{ kind: "photo", d: 6 }] : []), ...(v.us && v.them ? [{ kind: "score", d: 6 }] : []), ...bravo, { kind: "merci", d: 4.5 }, { kind: "end", d: 4 }];
  return [{ kind: "intro", d: 6 }, ...(hasPhoto ? [{ kind: "photo", d: 6 }] : []), ...bravo, { kind: "merci", d: 4.5 }, { kind: "end", d: 4 }];
}

function frame(c: Ctx, t: number, v: VData, a: Assets, color: string, scenes: Scene[], total: number, kindTag = "") {
  let acc = 0, idx = 0; for (let i = 0; i < scenes.length; i++) { if (t < acc + scenes[i].d) { idx = i; break; } acc += scenes[i].d; idx = i; }
  const sc = scenes[idx], u = Math.max(0, t - acc), d = sc.d;
  // fond
  const g = c.createRadialGradient(W / 2, H * 0.3, 0, W / 2, H * 0.3, H * 0.75); g.addColorStop(0, "#14214a"); g.addColorStop(1, INK); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const bg = a.bgs[idx % Math.max(1, a.bgs.length)]; if (bg) { c.save(); c.globalAlpha = 0.4 * Math.min(1, u / 0.5); cover(c, bg, 0, 0, W, H, 1.12 + 0.18 * (u / d), 0.4 + 0.2 * Math.sin(idx), 0.5); c.restore(); }
  const ov = c.createLinearGradient(0, 0, 0, H); ov.addColorStop(0, "rgba(7,11,24,.55)"); ov.addColorStop(0.45, "rgba(7,11,24,.3)"); ov.addColorStop(1, "rgba(7,11,24,.7)"); c.fillStyle = ov; c.fillRect(0, 0, W, H);
  const geo = courtGeometry(W / 2, H * 0.08, H * 0.84); c.save(); c.strokeStyle = "rgba(215,242,60,.08)"; c.lineWidth = 4;
  c.strokeRect(geo.rect.x, geo.rect.y, geo.rect.w, geo.rect.h); for (const l of geo.lines) { c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]); c.stroke(); } c.restore();
  for (let i = 0; i < 6; i++) { const x = ((i * 233 + t * (60 + i * 18)) % 1500) - 200; c.save(); c.globalAlpha = 0.5; c.transform(1, 0, -0.32, 1, 0, 0); const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "transparent"); gr.addColorStop(0.5, LIME + "55"); gr.addColorStop(1, "transparent"); c.fillStyle = gr; c.fillRect(x, 0, 6 + (i % 3) * 4, H); c.restore(); }
  for (let i = 0; i < 34; i++) { const sp = 30 + (i * 37) % 70; const y = H - ((t * sp + i * 173) % (H + 200)) + 100; const x = (i * 311) % W + 30 * Math.sin(t * 0.8 + i); const r = 2 + (i % 4); c.save(); c.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(t + i)); c.fillStyle = i % 3 ? GOLD : LIME; c.shadowColor = c.fillStyle; c.shadowBlur = r * 3; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.restore(); }
  { const cc = (t * 0.22) % 1, bx = -80 + cc * (W + 160), s = Math.abs(Math.sin(cc * Math.PI * 4)), by = H - 120 - s * 360, sq = s < 0.08 ? 0.75 : 1;
    c.save(); c.globalAlpha = 0.85; const bgd = c.createRadialGradient(bx - 8, by - 8, 2, bx, by, 27); bgd.addColorStop(0, "#f4ff7a"); bgd.addColorStop(1, "#c3df1c"); c.fillStyle = bgd; c.shadowColor = "#d7f23c99"; c.shadowBlur = 30; c.beginPath(); c.ellipse(bx, by, 27, 27 * sq, 0, 0, 7); c.fill(); c.restore(); }
  // contenu (zone sûre Facebook : 90 %)
  const fade = Math.min(ease(u / 0.2), ease((d - u) / 0.3));
  c.save(); c.globalAlpha = fade; c.translate(60, 150); c.scale(0.9, 0.9);
  const zoom = 1 + 0.05 * Math.max(0, 1 - u / 0.5); c.translate(W / 2, H / 2); c.scale(zoom, zoom); c.translate(-W / 2, -H / 2);
  const names = v.names.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  const CY = H / 2;
  switch (sc.kind) {
    case "intro": {
      badge(c, a, W / 2, CY - 520, 190 * ease((u - 0.2) / 0.5)); text(c, "TENNIS CLUB HOUDAN", W / 2, CY - 360, { px: 48, color: GOLD, spacing: 18, alpha: ease((u - 0.8) / 0.5), maxW: 960 });
      text(c, v.kicker, W / 2, CY - 250, { px: 70, color: LIME, skew: true, glitch: Math.max(0, 1 - (u - 1.1) / 0.35), alpha: ease((u - 1.1) / 0.3), maxW: 940 });
      const lines = wrap(c, v.title, 130, 940).slice(0, 4); lines.forEach((l, i) => { const a0 = ease((u - 1.5 - i * 0.35) / 0.4); text(c, l, W / 2 + (1 - a0) * (i % 2 ? 900 : -900), CY - 90 + i * 150, { px: 130, skew: true, glitch: Math.max(0, 1 - (u - 1.5 - i * 0.35) / 0.35), alpha: a0, maxW: 940 }); });
      const p = popf((u - 3.6) / 0.5); if (p > 0) { c.save(); c.translate(W / 2, CY + 420); c.scale(p, p); c.transform(1, 0, -0.14, 1, 0, 0); const px = fit(c, v.dateText, 50, 820, 6); c.fillStyle = LIME; c.fillRect(-c.measureText(v.dateText).width / 2 - 40, -px * 0.9, c.measureText(v.dateText).width + 80, px * 1.8); c.fillStyle = INK; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(v.dateText, 0, 0); c.restore(); }
      break; }
    case "hook": {
      const x = (1 - easeIO(u / 0.5)) * -1200; c.fillStyle = LIME; c.fillRect(-100 + x, CY - 420, W + 200, 8); c.fillRect(-100 - x, CY + 420, W + 200, 8);
      const L = v.hook.split("\n").filter(Boolean).slice(0, 4); L.forEach((l, i) => text(c, l, W / 2, CY - ((L.length - 1) * 75) + i * 150 - 20, { px: 150, color: i === L.length - 1 && L.length > 1 ? LIME : WHITE, skew: true, glitch: Math.max(0, 1 - (u - 0.4 - i * 0.6) / 0.35), alpha: ease((u - 0.4 - i * 0.6) / 0.25), maxW: 940 }));
      const sub = wrap(c, v.hookSub, 52, 820); sub.forEach((l, i) => text(c, l, W / 2, CY + 250 + i * 64, { px: 52, alpha: ease((u - 2.6) / 0.8) * 0.92, maxW: 860, shadow: false }));
      break; }
    case "infos": {
      text(c, "À RETENIR", W / 2, CY - 480, { px: 50, color: GOLD, spacing: 20, alpha: ease(u / 0.5) });
      const rows = v.infos.slice(0, 5), rh = 190, top = CY - (rows.length * rh) / 2 + 20;
      c.save(); c.fillStyle = "#0c1a3d"; c.strokeStyle = GOLD; c.lineWidth = 4; rrect(c, 90, top - 24, 900, rows.length * rh + 48, 6); c.fill(); c.stroke(); c.restore();
      rows.forEach((r, i) => { const at = 0.6 + i * 0.8, pp = ease((u - at) / 0.5), y = top + i * rh + rh / 2;
        c.save(); c.globalAlpha = pp; c.translate((1 - pp) * 120, 0); if (i) { c.fillStyle = GOLD + "44"; c.fillRect(110, y - rh / 2, 860, 2); }
        c.fillStyle = color; c.fillRect(90, y - rh / 2 + 6, 16, rh - 12);
        c.textAlign = "left"; c.textBaseline = "middle"; setFont(c, 30, 8); c.fillStyle = GOLD; c.fillText(r.k, 140, y - 46);
        const lines = wrap(c, r.v, 64, 800).slice(0, 2); const px = lines.length > 1 ? 54 : 70; setFont(c, px); c.fillStyle = WHITE; lines.forEach((l, j) => { const p2 = fit(c, l, px, 800); c.fillText(l, 140, y + 14 + j * (p2 + 6) - (lines.length > 1 ? 20 : 0)); }); c.restore(); });
      break; }
    case "cta": {
      const L = wrap(c, v.cta, 130, 900).slice(0, 3); L.forEach((l, i) => text(c, l, W / 2, CY - 160 + i * 150, { px: 130, color: i === L.length - 1 ? LIME : WHITE, skew: true, glitch: Math.max(0, 1 - (u - 0.3 - i * 0.5) / 0.35), alpha: ease((u - 0.3 - i * 0.5) / 0.25), maxW: 940 }));
      if (v.ctaSub) wrap(c, v.ctaSub, 50, 860).slice(0, 3).forEach((l, i) => text(c, l, W / 2, CY + 260 + i * 62, { px: 50, color: GOLD, alpha: ease((u - 2) / 0.6), maxW: 880, shadow: false }));
      break; }
    case "photo": {
      text(c, kindTag === "TOURNOI" ? "LE TOURNOI" : kindTag === "EQUIPES" ? "L'ÉQUIPE" : "EN IMAGES", W / 2, CY - 470, { px: 50, color: GOLD, spacing: 20, alpha: ease(u / 0.6) });
      const k = u / d, pp = popf((u - 0.2) / 0.7); c.save(); c.translate(W / 2, CY - 100); c.rotate((-3 + 2 * k) * Math.PI / 180); c.scale(pp, pp);
      const pw = 920, ph = 620; c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = 80; c.fillStyle = "#fff"; c.fillRect(-pw / 2 - 12, -ph / 2 - 12, pw + 24, ph + 24); c.shadowBlur = 0;
      if (a.photo) cover(c, a.photo, -pw / 2, -ph / 2, pw, ph, 1.04 + 0.14 * k); c.restore();
      text(c, kindTag === "EQUIPES" && v.teamName ? v.teamName : v.title, W / 2, CY + 340, { px: 76, skew: true, alpha: ease((u - 1.2) / 0.6), maxW: 940 }); break; }
    case "score": {
      text(c, "LE RÉSULTAT", W / 2, CY - 440, { px: 52, color: GOLD, spacing: 22, alpha: ease(u / 0.5) });
      text(c, "TC HOUDAN", W / 2, CY - 300, { px: 84, alpha: ease((u - 0.5) / 0.5) });
      const sw = popf((u - 1.4) / 0.5), sl = popf((u - 2.2) / 0.5);
      c.save(); c.translate(W / 2 - 230, CY); c.scale(sw, sw); text(c, v.us, 0, 0, { px: 320, color: LIME, skew: true, maxW: 320 }); c.restore();
      text(c, "–", W / 2, CY - 10, { px: 150, alpha: ease((u - 1.8) / 0.4) });
      c.save(); c.translate(W / 2 + 230, CY); c.scale(sl, sl); text(c, v.them, 0, 0, { px: 320, color: "#c9ced9", skew: true, maxW: 320 }); c.restore();
      text(c, v.club || "ADVERSAIRE", W / 2, CY + 260, { px: 84, color: "#c9ced9", alpha: ease((u - 0.9) / 0.5) });
      if (v.venue) text(c, v.venue.toUpperCase(), W / 2, CY + 345, { px: 40, color: GOLD, spacing: 12, alpha: ease((u - 1.2) / 0.5), shadow: false });
      const us = parseInt(v.us, 10), them = parseInt(v.them, 10), win = us > them, lose = us < them; const label = win ? "VICTOIRE" : lose ? "DÉFAITE" : "MATCH NUL";
      const p = popf((u - 3.2) / 0.5); if (p > 0) { c.save(); c.translate(W / 2, CY + 450); c.rotate(-4 * Math.PI / 180); c.scale(p, p); const px = 84; setFont(c, px, 14); const w = c.measureText(label).width + 140; c.shadowColor = "rgba(0,0,0,.5)"; c.shadowBlur = 40; c.fillStyle = win ? "#1f8a4c" : lose ? "#b42318" : "#6b7280"; c.fillRect(-w / 2, -70, w, 140); c.shadowBlur = 0; c.fillStyle = WHITE; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(label, 0, 0); c.restore(); }
      break; }
    case "winner": {
      text(c, "LE VAINQUEUR", W / 2, CY - 470, { px: 56, color: GOLD, spacing: 24, alpha: ease(u / 0.5) });
      if (v.title) text(c, v.title, W / 2, CY - 370, { px: 44, color: "#c9ced9", alpha: ease((u - 0.2) / 0.5), maxW: 900, shadow: false });
      c.save(); c.translate(W / 2, CY - 160); const s0 = popf((u - 0.6) / 0.6); c.scale(s0, s0); c.shadowColor = GOLD; c.shadowBlur = 50; c.fillStyle = GOLD; c.beginPath(); c.moveTo(-150, -110); c.lineTo(150, -110); c.lineTo(110, 40); c.quadraticCurveTo(0, 130, -110, 40); c.closePath(); c.fill(); c.fillRect(-18, 40, 36, 70); c.fillRect(-100, 110, 200, 34); c.shadowBlur = 0; c.fillStyle = "#fff6cf"; c.font = '900 110px "DM Sans", sans-serif'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("★", 0, -30); c.restore();
      text(c, v.winner, W / 2, CY + 120, { px: 150, skew: true, glitch: Math.max(0, 1 - (u - 1.2) / 0.4), alpha: ease((u - 1.2) / 0.3), maxW: 940 });
      if (v.winnerRank) text(c, v.winnerRank, W / 2, CY + 240, { px: 56, color: LIME, alpha: ease((u - 2) / 0.5), maxW: 800 });
      if (v.finalScore) text(c, v.finalScore, W / 2, CY + 360, { px: 100, alpha: ease((u - 2.6) / 0.5), maxW: 900 });
      if (v.finalist) text(c, `Finaliste : ${v.finalist}`, W / 2, CY + 470, { px: 56, color: "#c9ced9", alpha: ease((u - 3.2) / 0.5), maxW: 900, shadow: false });
      break; }
    case "names": {
      text(c, kindTag === "EQUIPES" ? "BRAVO À L'ÉQUIPE" : "BRAVO À TOUS", W / 2, CY - 120 - names.length * 90, { px: 80, color: LIME, skew: true, alpha: ease(u / 0.5), maxW: 900 });
      const rh = names.length > 5 ? 130 : 160, top = CY - (names.length * rh) / 2 + 40;
      c.save(); c.fillStyle = "#0c1a3d"; c.strokeStyle = GOLD; c.lineWidth = 4; rrect(c, 90, top, 900, names.length * rh, 4); c.fill(); c.stroke(); c.restore();
      names.forEach((n, i) => { const at = 0.8 + i * 0.4, pp = ease((u - at) / 0.4); c.save(); c.globalAlpha = pp; c.translate((1 - pp) * 120, 0); if (i) { c.fillStyle = GOLD + "44"; c.fillRect(100, top + i * rh, 880, 2); } c.fillStyle = LIME; c.fillRect(90, top + i * rh, 18, rh); c.textAlign = "left"; c.textBaseline = "middle"; const px = fit(c, n.toUpperCase(), 92, 780); c.fillStyle = WHITE; c.fillText(n.toUpperCase(), 140, top + i * rh + rh / 2); c.restore(); });
      break; }
    case "merci": {
      const L = wrap(c, v.thanks, 130, 900).slice(0, 3); L.forEach((l, i) => text(c, l, W / 2, CY - 100 + i * 150 - (L.length - 1) * 75, { px: 130, color: i === L.length - 1 ? LIME : WHITE, skew: true, glitch: Math.max(0, 1 - (u - 0.3 - i * 0.6) / 0.35), alpha: ease((u - 0.3 - i * 0.6) / 0.25), maxW: 940 }));
      break; }
    case "end": {
      badge(c, a, W / 2, CY - 200, 300 * ease(u / 0.6)); text(c, "TENNIS CLUB HOUDAN", W / 2, CY + 40, { px: 60, color: GOLD, spacing: 16, alpha: ease((u - 0.6) / 0.6), maxW: 940 });
      text(c, v.title, W / 2, CY + 150, { px: 52, alpha: ease((u - 1.2) / 0.6), maxW: 900, shadow: false }); break; }
  }
  c.restore();
  // logo fixe (sauf accueil et fin), flash, vignette, fondu final
  if (sc.kind !== "intro" && sc.kind !== "end") { c.save(); c.globalAlpha = 0.95 * ease(t / 0.8); badge(c, a, W / 2, 250, 175); c.restore(); }
  c.fillStyle = `rgba(255,255,255,${Math.max(0, 1 - u * 5) * 0.35})`; c.fillRect(0, 0, W, H);
  const vg = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, `rgba(0,0,0,${0.6 + 0.2 * Math.pow(Math.max(0, Math.sin(t * 4.2)), 6)})`); c.fillStyle = vg; c.fillRect(0, 0, W, H);
  if (t > total - 0.8) { c.fillStyle = `rgba(0,0,0,${clamp((t - (total - 0.8)) / 0.8)})`; c.fillRect(0, 0, W, H); }
}

// ---------- fenêtre ----------
const MIMES = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
export function EventVideo({ e, onClose }: { e: ClubEvent; onClose: () => void }) {
  const [v, setV] = useState<VData>(() => defaults(e));
  const [photo, setPhoto] = useState<string>("");
  const [state, setState] = useState<"idle" | "play" | "rec" | "done">("idle");
  const [prog, setProg] = useState(0);
  const [out, setOut] = useState<{ url: string; ext: string } | null>(null);
  const [msg, setMsg] = useState("");
  const cv = useRef<HTMLCanvasElement>(null);
  const assets = useRef<Assets>({ logo: null, bgs: [], photo: null });
  const raf = useRef(0);
  const color = colorOf(e);
  const hasPhoto = !!photo;
  const scenes = useMemo(() => scenesOf(v, hasPhoto, e.kind), [v, hasPhoto, e.kind]);
  const total = scenes.reduce((s, x) => s + x.d, 0) + 0.8;
  const sup = typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && !!HTMLCanvasElement.prototype.captureStream;
  const set = <K extends keyof VData>(k: K, val: VData[K]) => setV((s) => ({ ...s, [k]: val }));

  // images et polices
  useEffect(() => {
    let dead = false;
    (async () => {
      try { await document.fonts.load('900 40px "DM Sans"'); } catch { /* ignore */ }
      const [logo, ...bgs] = await Promise.all([loadImg("/logo-tch.png"), ...BG_PHOTOS.map((n) => loadImg(`/${n}.jpg`))]);
      if (dead) return;
      const off = document.createElement("canvas"); off.width = 420; off.height = Math.round(420 * (logo.naturalHeight / Math.max(1, logo.naturalWidth)));
      const oc = off.getContext("2d")!; oc.fillStyle = "#0d1426"; oc.fillRect(0, 0, off.width, off.height); oc.globalCompositeOperation = "destination-in"; oc.drawImage(logo, 0, 0, off.width, off.height);
      assets.current.logo = off; assets.current.bgs = bgs.filter((b) => b.naturalWidth > 0); draw(0);
    })();
    return () => { dead = true; cancelAnimationFrame(raf.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let dead = false; if (!photo) { assets.current.photo = null; return; } loadImg(photo).then((i) => { if (!dead) { assets.current.photo = i; draw(0); } }); return () => { dead = true; }; }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (out) URL.revokeObjectURL(out.url); }, [out]);
  useEffect(() => { const k = (ev: KeyboardEvent) => { if (ev.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const draw = (t: number) => { const c = cv.current?.getContext("2d"); if (!c) return; frame(c, t, v, assets.current, color, scenes, total, e.kind); };
  useEffect(() => { if (state === "idle" || state === "done") draw(Math.min(2.5, total)); }, [v, scenes, state]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (record: boolean) => {
    cancelAnimationFrame(raf.current); setMsg(""); setOut(null);
    const canvas = cv.current!; let rec: MediaRecorder | null = null; const chunks: Blob[] = []; let mime = "";
    if (record) {
      mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      try { rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime || undefined, videoBitsPerSecond: 8_000_000 }); } catch { setMsg("Ce navigateur ne peut pas enregistrer la vidéo. Essaie avec Chrome ou Edge sur ordinateur."); return; }
      rec.ondataavailable = (d) => { if (d.data.size) chunks.push(d.data); };
      rec.onstop = () => { const type = rec!.mimeType || mime || "video/webm"; const blob = new Blob(chunks, { type }); setOut({ url: URL.createObjectURL(blob), ext: type.includes("mp4") ? "mp4" : "webm" }); setState("done"); };
      rec.start(250);
    }
    setState(record ? "rec" : "play"); const t0 = performance.now();
    const tick = () => { const t = (performance.now() - t0) / 1000; draw(Math.min(t, total)); setProg(Math.min(1, t / total)); if (t < total) raf.current = requestAnimationFrame(tick); else { if (rec) rec.stop(); else setState("idle"); } };
    raf.current = requestAnimationFrame(tick);
  };
  const stop = () => { cancelAnimationFrame(raf.current); setState("idle"); setProg(0); };
  const fileName = `video-${e.kind.toLowerCase()}-${e.startDate}.${out?.ext ?? "webm"}`;
  const busy = state === "play" || state === "rec";
  const inp = "mt-1 w-full rounded-sm border border-line bg-white p-2 text-sm text-ink";
  const lab = "block text-xs font-semibold uppercase tracking-wide text-muted";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#0b1020] text-white" role="dialog" aria-label="Créer une vidéo de l'événement">
      <div className="flex items-center gap-3 border-b border-white/15 px-4 py-3">
        <b className="min-w-0 flex-1 truncate">Vidéo · {titleOf(e)}</b>
        <button type="button" className="rounded-sm border border-white/40 px-3 py-2 text-sm" onClick={onClose}>Fermer</button>
      </div>
      <div className="grid flex-1 gap-4 overflow-auto p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="space-y-3 rounded-sm bg-white p-4 text-ink">
          <p className="m-0 rounded-sm bg-[#fff3c4] p-2 text-sm">La vidéo est fabriquée dans ton navigateur : rien n'est envoyé sur Internet. Photos de joueurs adultes avec leur accord ; photos d'enfants seulement avec l'accord des parents, et prénoms seulement.</p>
          <div className="flex gap-2" role="group" aria-label="Type de vidéo">
            {([["annonce", "Annonce (avant)"], ["resultat", "Résultat (après)"]] as const).map(([m, l]) => <button key={m} type="button" aria-pressed={v.mode === m} onClick={() => set("mode", m)} className={`btn-outline flex-1 ${v.mode === m ? "!bg-ink !text-white" : ""}`}>{l}</button>)}
          </div>
          <label className={lab}>Titre de l'événement<input className={inp} value={v.title} maxLength={90} onChange={(x) => set("title", x.target.value)} /></label>
          <label className={lab}>Sous le logo<input className={inp} value={v.kicker} maxLength={40} onChange={(x) => set("kicker", x.target.value)} /></label>
          <label className={lab}>Date écrite<input className={inp} value={v.dateText} maxLength={60} onChange={(x) => set("dateText", x.target.value)} /></label>
          {v.mode === "annonce" ? (<>
            <label className={lab}>Accroche (une ligne par retour)<textarea className={inp} rows={3} value={v.hook} maxLength={80} onChange={(x) => set("hook", x.target.value)} /></label>
            <label className={lab}>Phrase sous l'accroche<input className={inp} value={v.hookSub} maxLength={90} onChange={(x) => set("hookSub", x.target.value)} /></label>
            <fieldset className="m-0 rounded-sm border border-line p-2"><legend className={lab}>À retenir (5 lignes au plus)</legend>
              {v.infos.map((r, i) => <div key={i} className="mt-1 flex gap-1"><input className={inp + " !mt-0 max-w-[7rem]"} aria-label={`Titre ${i + 1}`} value={r.k} maxLength={14} onChange={(x) => set("infos", v.infos.map((y, j) => (j === i ? { ...y, k: x.target.value.toUpperCase() } : y)))} /><input className={inp + " !mt-0"} aria-label={`Texte ${i + 1}`} value={r.v} maxLength={90} onChange={(x) => set("infos", v.infos.map((y, j) => (j === i ? { ...y, v: x.target.value } : y)))} /><button type="button" className="btn-outline" aria-label="Retirer cette ligne" onClick={() => set("infos", v.infos.filter((_, j) => j !== i))}>✕</button></div>)}
              {v.infos.length < 5 && <button type="button" className="btn-outline mt-2" onClick={() => set("infos", [...v.infos, { k: "INFO", v: "" }])}>＋ Ajouter une ligne</button>}
            </fieldset>
            <label className={lab}>Appel final<input className={inp} value={v.cta} maxLength={60} onChange={(x) => set("cta", x.target.value)} /></label>
            <label className={lab}>Où s'inscrire (facultatif)<input className={inp} value={v.ctaSub} maxLength={120} onChange={(x) => set("ctaSub", x.target.value)} /></label>
          </>) : (<>
            {e.kind === "TOURNOI" ? (<>
              <label className={lab}>Vainqueur (prénom)<input className={inp} value={v.winner} maxLength={40} placeholder="Prénom" onChange={(x) => set("winner", x.target.value)} /></label>
              <label className={lab}>Son classement (facultatif)<input className={inp} value={v.winnerRank} maxLength={30} placeholder="30/1" onChange={(x) => set("winnerRank", x.target.value)} /></label>
              <label className={lab}>Score de la finale (facultatif)<input className={inp} value={v.finalScore} maxLength={40} placeholder="6/3 6/4" onChange={(x) => set("finalScore", x.target.value)} /></label>
              <label className={lab}>Finaliste (prénom, facultatif)<input className={inp} value={v.finalist} maxLength={40} onChange={(x) => set("finalist", x.target.value)} /></label>
              <label className={lab}>Bravo aussi à (demi-finalistes, participants… prénoms séparés par des virgules)<input className={inp} value={v.names} maxLength={160} onChange={(x) => set("names", x.target.value)} /></label>
            </>) : e.kind === "EQUIPES" ? (<>
              <div className="grid grid-cols-[1fr_1fr] gap-2">
                <label className={lab}>Score de Houdan<input className={inp} inputMode="numeric" value={v.us} maxLength={3} onChange={(x) => set("us", x.target.value.replace(/\D/g, ""))} /></label>
                <label className={lab}>Score de l'adversaire<input className={inp} inputMode="numeric" value={v.them} maxLength={3} onChange={(x) => set("them", x.target.value.replace(/\D/g, ""))} /></label>
              </div>
              <label className={lab}>Club rencontré<input className={inp} value={v.club} maxLength={50} onChange={(x) => set("club", x.target.value)} /></label>
              <div className="flex gap-2" role="group" aria-label="Où s'est joué le match">
                {["À domicile", "En déplacement"].map((o) => <button key={o} type="button" aria-pressed={v.venue === o} className={`btn-outline flex-1 ${v.venue === o ? "!bg-ink !text-white" : ""}`} onClick={() => set("venue", v.venue === o ? "" : o)}>{o}</button>)}
              </div>
              <label className={lab}>Équipe (écrite sous la photo)<input className={inp} value={v.teamName} maxLength={60} onChange={(x) => set("teamName", x.target.value)} /></label>
              <label className={lab}>Joueurs de la rencontre (prénoms séparés par des virgules)<input className={inp} value={v.names} maxLength={160} placeholder="Alexandre, Jean Pierre, Vivien" onChange={(x) => set("names", x.target.value)} /></label>
            </>) : (
              <label className={lab}>Bravo à (prénoms séparés par des virgules, facultatif)<input className={inp} value={v.names} maxLength={160} onChange={(x) => set("names", x.target.value)} /></label>
            )}
            <label className={lab}>Mot de fin<input className={inp} value={v.thanks} maxLength={60} onChange={(x) => set("thanks", x.target.value)} /></label>
            <div>
              <span className={lab}>{e.kind === "TOURNOI" ? "Photo (le vainqueur, la remise des prix…)" : e.kind === "EQUIPES" ? "Photo de l'équipe" : "Photo"} (facultatif)</span>
              <label className="btn-outline mt-1 inline-block cursor-pointer">{photo ? "Changer la photo" : "Choisir une photo"}<input type="file" accept="image/*" hidden onChange={async (x) => { const f = x.target.files?.[0]; if (f) setPhoto(await photoFromFile(f)); }} /></label>
              {photo && <button type="button" className="btn-outline ml-2" onClick={() => setPhoto("")}>Retirer</button>}
            </div>
          </>)}
        </div>
        <div className="space-y-3">
          <canvas ref={cv} width={W} height={H} className="mx-auto block rounded-sm border border-white/20" style={{ width: "min(100%, 340px)", aspectRatio: "9 / 16", background: INK }} aria-label="Aperçu de la vidéo" />
          <div className="h-2 overflow-hidden rounded-full bg-white/15" aria-hidden><div className="h-full bg-[#d7f23c]" style={{ width: `${prog * 100}%` }} /></div>
          <p className="m-0 text-center text-sm text-white/80">Durée : {Math.round(total)} s · format vertical (Facebook, Instagram, WhatsApp)</p>
          <div className="grid gap-2">
            {!busy && <button type="button" className="btn-outline !border-white/50 !text-white hover:!bg-white hover:!text-ink" onClick={() => run(false)}>▶ Voir l'aperçu</button>}
            {!busy && sup && <button type="button" className="btn-clay" onClick={() => run(true)}>Créer la vidéo</button>}
            {busy && <button type="button" className="btn-outline !border-white/50 !text-white" onClick={stop}>{state === "rec" ? "Arrêter l'enregistrement" : "Arrêter l'aperçu"}</button>}
            {state === "rec" && <p className="m-0 text-center text-sm text-[#d7f23c]" role="status">Enregistrement en cours : laisse cette fenêtre ouverte ({Math.max(0, Math.round(total * (1 - prog)))} s).</p>}
            {out && <a className="btn-clay text-center" href={out.url} download={fileName}>Télécharger la vidéo ({out.ext})</a>}
            {out && <video className="mx-auto w-full max-w-[340px] rounded-sm" src={out.url} controls playsInline />}
            {!sup && <p className="m-0 text-sm text-[#ffb4a8]">Ce navigateur ne sait pas enregistrer la vidéo : utilise Chrome ou Edge sur ordinateur.</p>}
            {msg && <p className="m-0 text-sm text-[#ffb4a8]" role="alert">{msg}</p>}
            {out?.ext === "webm" && <p className="m-0 text-xs text-white/70">Format .webm : Facebook l'accepte le plus souvent ; sinon, convertis-le en .mp4 (je peux t'aider).</p>}
          </div>
        </div>
      </div>
      <span hidden>{venueOf(e)}</span>
    </div>
  );
}
