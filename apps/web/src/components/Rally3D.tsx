import { useEffect, useMemo, useRef, useState } from "react";
import { NET_Y, XC, courtBox, courtOf, type Point, type Setup, type Who } from "../matchStats";
import { BALL_R, FPS, build, playerAt, type Rally } from "../rally3d";
import { COMMENTATORS, commentary } from "../commentary";

type V3 = { x: number; y: number; z: number };
type Cam = { eye: V3; target: V3; fov: number };

// Monde : x = largeur du court, y = longueur (comme à l'écran), z = hauteur. On passe en (x, -y, z) pour avoir un repère direct.
const W = (p: V3): V3 => ({ x: p.x, y: -p.y, z: p.z });
const CAMS: Record<string, { label: string; cam: Cam }> = {
  tribune: { label: "Tribune", cam: { eye: { x: XC + 17, y: NET_Y, z: 3.2 }, target: { x: XC, y: NET_Y, z: 1.5 }, fov: 80 } },
  fond: { label: "Derrière l'enfant", cam: { eye: { x: XC, y: 23.77 + 9.5, z: 2.4 }, target: { x: XC, y: NET_Y - 1, z: 0.9 }, fov: 58 } },
  haut: { label: "Vue de télé", cam: { eye: { x: XC, y: 23.77 + 15, z: 10 }, target: { x: XC, y: NET_Y + 1, z: 0 }, fov: 52 } },
};

function basis(c: Cam) {
  const e = W(c.eye);
  const t = W(c.target);
  const f = norm({ x: t.x - e.x, y: t.y - e.y, z: t.z - e.z });
  const r = norm(cross(f, { x: 0, y: 0, z: 1 }));
  const u = cross(r, f);
  return { e, f, r, u };
}
const norm = (a: V3): V3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub3 = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const norm3 = norm;

// grains de terre battue (tirés une fois, toujours les mêmes)
function mulberry(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SPECKS = (() => {
  const r = mulberry(7);
  return Array.from({ length: 1300 }, () => ({ u: r(), v: r(), s: 0.5 + r() * 1.6, a: 0.05 + r() * 0.17, l: r() < 0.5 }));
})();

export default function Rally3D({ setup, point, deuce, names, onEnd }: { setup: Setup; point: Point; deuce: boolean; names: { me: string; opp: string }; onEnd?: () => void }) {
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [camId, setCamId] = useState("tribune");
  const [speed, setSpeed] = useState(0.5);
  const [playing, setPlaying] = useState(true);
  const [tNow, setTNow] = useState(0);
  const tRef = useRef(0);
  const [size, setSize] = useState({ w: 360, h: 300 });
  const rally: Rally | null = useMemo(() => build(setup, point, deuce), [setup, point, deuce]);
  const court = courtOf(setup);
  const cb = courtBox(court);
  // commentaires « comme à la télé » (deux commentateurs ; phrases écrites à l'avance, rien n'est envoyé)
  const [talk, setTalk] = useState(() => { try { return localStorage.getItem("cc-commentaires") !== "non"; } catch { return true; } });
  const [voice, setVoice] = useState(() => { try { return localStorage.getItem("cc-voix") !== "non"; } catch { return true; } });
  const lines = useMemo(() => (rally ? commentary(setup, point, deuce, rally, names) : []), [rally, setup, point, deuce, names.me, names.opp]);
  // texte lu à voix haute : sans aucun prénom (« l'enfant », « l'adversaire »), mêmes phrases et mêmes instants que les sous-titres
  const spoken = useMemo(() => (rally ? commentary(setup, point, deuce, rally, { me: "Mon enfant", opp: "Adversaire" }) : []), [rally, setup, point, deuce]);
  let lineIdx = -1;
  for (let k = 0; k < lines.length && lines[k].t <= tNow; k++) lineIdx = k;
  const speech = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
  const [hasVoice, setHasVoice] = useState(false);
  useEffect(() => {
    if (!speech) return;
    const check = () => setHasVoice(speech.getVoices().some((v) => v.lang.startsWith("fr")));
    check();
    speech.addEventListener?.("voiceschanged", check);
    return () => speech.removeEventListener?.("voiceschanged", check);
  }, [speech]);
  // la voix : une voix française de l'appareil (on préfère celles installées dessus) ; le texte lu ne contient jamais de prénom
  useEffect(() => {
    if (!speech || !voice || !talk || !playing || lineIdx < 0) return;
    const l = spoken[lineIdx] ?? lines[lineIdx];
    const all = speech.getVoices().filter((v) => v.lang.startsWith("fr"));
    const fr = all.some((v) => v.localService) ? all.filter((v) => v.localService) : all;
    if (!fr.length) return;
    const u = new SpeechSynthesisUtterance(l.text);
    u.voice = fr[l.voice % fr.length];
    u.lang = "fr-FR";
    u.pitch = l.voice === 0 ? 1 : 0.8;
    u.rate = 1.05;
    speech.speak(u);
  }, [lineIdx, voice, talk, playing, speech]);
  useEffect(() => () => { speech?.cancel(); }, [speech]);

  useEffect(() => {
    tRef.current = 0;
    setTNow(0);
    setPlaying(true);
    speech?.cancel(); // nouveau point : on coupe la voix de l'ancien
  }, [rally]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.max(280, Math.round(el.clientWidth));
      setSize({ w, h: Math.round(Math.min(window.innerHeight * 0.62, w * (camId === "tribune" ? 0.56 : 0.85))) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [camId]);

  // boucle d'animation
  useEffect(() => {
    if (!playing || !rally) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); // jamais négatif (le 1er repère d'animation peut précéder l'horloge)
      last = now;
      tRef.current = Math.min(rally.dur, tRef.current + dt * speed);
      setTNow(tRef.current);
      if (tRef.current >= rally.dur) {
        setPlaying(false);
        endRef.current?.();
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, rally]);

  // dessin
  useEffect(() => {
    const canvas = cv.current;
    if (!canvas || !rally) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const g = canvas.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const S = rally.samples;
    const idx = Math.min(S.length - 1, Math.floor(tNow * FPS));
    const cur = S[idx];
    // la caméra suit doucement la balle
    const base = CAMS[camId].cam;
    const fx = (cur.x - base.target.x) * 0.2;
    const fy = (cur.y - base.target.y) * 0.2;
    const cam: Cam = { eye: { x: base.eye.x + fx * 0.5, y: base.eye.y + fy * 0.5, z: base.eye.z }, target: { x: base.target.x + fx, y: base.target.y + fy, z: base.target.z }, fov: base.fov };
    const B = basis(cam);
    const F = size.w / 2 / Math.tan((cam.fov * Math.PI) / 360);
    const cx = size.w / 2;
    const cy = size.h / 2;
    const cam3 = (p: V3) => {
      const q = W(p);
      const v = { x: q.x - B.e.x, y: q.y - B.e.y, z: q.z - B.e.z };
      return { r: dot(v, B.r), u: dot(v, B.u), d: dot(v, B.f) };
    };
    const proj = (p: V3) => {
      const c = cam3(p);
      if (c.d < 0.2) return null;
      return { x: cx + (F * c.r) / c.d, y: cy - (F * c.u) / c.d, d: c.d };
    };
    // polygone découpé devant la caméra (pour les grands sols et les murs)
    const clipPoly = (pts: V3[]) => {
      const cs = pts.map(cam3);
      const out: { r: number; u: number; d: number }[] = [];
      const NEAR = 0.3;
      for (let i = 0; i < cs.length; i++) {
        const a = cs[i];
        const b = cs[(i + 1) % cs.length];
        const ain = a.d >= NEAR;
        const bin = b.d >= NEAR;
        if (ain) out.push(a);
        if (ain !== bin) {
          const t = (NEAR - a.d) / (b.d - a.d);
          out.push({ r: a.r + (b.r - a.r) * t, u: a.u + (b.u - a.u) * t, d: NEAR });
        }
      }
      return out.map((c) => ({ x: cx + (F * c.r) / c.d, y: cy - (F * c.u) / c.d, d: c.d }));
    };
    const fillPoly = (pts: V3[], fill: string | ((y0: number, y1: number) => CanvasGradient | string)) => {
      const pp = clipPoly(pts);
      if (pp.length < 3) return;
      g.beginPath();
      pp.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      g.closePath();
      if (typeof fill === "string") g.fillStyle = fill;
      else g.fillStyle = fill(Math.min(...pp.map((q) => q.y)), Math.max(...pp.map((q) => q.y)));
      g.fill();
    };
    const poly = (pts: V3[], fill: string) => fillPoly(pts, fill);
    const line = (a: V3, b: V3, w: number, col: string) => {
      const pa = proj(a);
      const pb = proj(b);
      if (!pa || !pb) return;
      g.beginPath();
      g.moveTo(pa.x, pa.y);
      g.lineTo(pb.x, pb.y);
      g.lineWidth = Math.max(1, (F * w) / ((pa.d + pb.d) / 2));
      g.strokeStyle = col;
      g.stroke();
    };
    const smooth = (t: number) => {
      const u = Math.min(1, Math.max(0, t));
      return u * u * (3 - 2 * u);
    };
    const lerp3 = (a: V3, b: V3, t: number): V3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    const tone = (hex: string, k: number) => {
      const n = parseInt(hex.slice(1), 16);
      const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
      return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
    };
    const capsule = (a: V3, b: V3, wa: number, wb: number, col: string) => {
      const pa = proj(a);
      const pb = proj(b);
      if (!pa || !pb) return;
      const ra = Math.max(0.8, (F * wa) / pa.d / 2);
      const rb = Math.max(0.8, (F * wb) / pb.d / 2);
      const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      // ombrage : plus clair à gauche, plus sombre à droite (lumière du dessus-gauche)
      if (col.startsWith("#") && col.length === 7) {
        const x0 = Math.min(pa.x - ra, pb.x - rb);
        const x1 = Math.max(pa.x + ra, pb.x + rb);
        const gr = g.createLinearGradient(x0, 0, x1 + 0.01, 0);
        gr.addColorStop(0, tone(col, 1.1));
        gr.addColorStop(0.45, col);
        gr.addColorStop(1, tone(col, 0.74));
        g.fillStyle = gr;
      } else g.fillStyle = col;
      g.beginPath();
      g.moveTo(pa.x + nx * ra, pa.y + ny * ra);
      g.lineTo(pb.x + nx * rb, pb.y + ny * rb);
      g.lineTo(pb.x - nx * rb, pb.y - ny * rb);
      g.lineTo(pa.x - nx * ra, pa.y - ny * ra);
      g.closePath();
      g.fill();
      g.beginPath();
      g.arc(pa.x, pa.y, ra, 0, Math.PI * 2);
      g.arc(pb.x, pb.y, rb, 0, Math.PI * 2);
      g.fill();
    };

    // ───────── la salle (bulle) ─────────
    const Y0 = cb.y0;
    const Y1 = cb.y1;
    const alley = court.wid > 7 ? 1.37 : 0;
    const sky = g.createLinearGradient(0, 0, 0, size.h);
    sky.addColorStop(0, "#1b2230");
    sky.addColorStop(0.5, "#3b4456");
    sky.addColorStop(1, "#262c38");
    g.fillStyle = sky;
    g.fillRect(0, 0, size.w, size.h);
    const RX0 = -14, RX1 = 24, RY0 = Y0 - 13, RY1 = Y1 + 17;
    // sol de la salle
    poly([{ x: RX0, y: RY0, z: 0 }, { x: RX1, y: RY0, z: 0 }, { x: RX1, y: RY1, z: 0 }, { x: RX0, y: RY1, z: 0 }], "#2b3a33");
    // murs : bas en filet vert, haut en toile claire
    const wall = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const Q = (p: { x: number; y: number }, z: number): V3 => ({ x: p.x, y: p.y, z });
      fillPoly([Q(a, 3.4), Q(b, 3.4), Q(b, 12), Q(a, 12)], (y0, y1) => {
        const gr = g.createLinearGradient(0, y0, 0, y1);
        gr.addColorStop(0, "#7d869a");
        gr.addColorStop(1, "#3c4558");
        return gr;
      });
      fillPoly([Q(a, 0.9), Q(b, 0.9), Q(b, 3.4), Q(a, 3.4)], "#244a38");
      fillPoly([Q(a, 0), Q(b, 0), Q(b, 0.9), Q(a, 0.9)], "#1b2a46");
      // panneaux de couleur sur le bandeau du bas
      const n = 9;
      for (let i = 0; i < n; i++) {
        const p0 = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n };
        const p1 = { x: a.x + ((b.x - a.x) * (i + 0.86)) / n, y: a.y + ((b.y - a.y) * (i + 0.86)) / n };
        fillPoly([Q(p0, 0.12), Q(p1, 0.12), Q(p1, 0.78), Q(p0, 0.78)], i % 3 === 0 ? "#b8471f" : i % 3 === 1 ? "#e9e4d6" : "#2f6fa8");
      }
      // montants du filet
      for (let i = 0; i <= 12; i++) {
        const p = { x: a.x + ((b.x - a.x) * i) / 12, y: a.y + ((b.y - a.y) * i) / 12 };
        line(Q(p, 0.9), Q(p, 3.4), 0.05, "rgba(0,0,0,.28)");
      }
    };
    wall({ x: RX0, y: RY0 }, { x: RX1, y: RY0 });
    wall({ x: RX0, y: RY0 }, { x: RX0, y: RY1 });
    wall({ x: RX1, y: RY0 }, { x: RX1, y: RY1 });
    wall({ x: RX0, y: RY1 }, { x: RX1, y: RY1 });
    // projecteurs du plafond (lueur douce)
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        const lp = proj({ x: -2 + i * 4.2, y: Y0 + 2 + j * 9.5, z: 9.5 });
        if (!lp) continue;
        const lr = Math.max(4, (F * 1.5) / lp.d);
        const lg = g.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, lr);
        lg.addColorStop(0, "rgba(255,246,220,.55)");
        lg.addColorStop(1, "rgba(255,246,220,0)");
        g.fillStyle = lg;
        g.fillRect(lp.x - lr, lp.y - lr, lr * 2, lr * 2);
      }
    }

    // ───────── la terre battue ─────────
    const SX0 = cb.x1 - alley - 3.5, SX1 = cb.x2 + alley + 3.5, SY0 = Y0 - 5.5, SY1 = Y1 + 5.5;
    const clayQuad: V3[] = [{ x: SX0, y: SY0, z: 0 }, { x: SX1, y: SY0, z: 0 }, { x: SX1, y: SY1, z: 0 }, { x: SX0, y: SY1, z: 0 }];
    poly(clayQuad, "#a14c2c");
    poly([{ x: cb.x1 - alley - 0.4, y: Y0 - 0.4, z: 0 }, { x: cb.x2 + alley + 0.4, y: Y0 - 0.4, z: 0 }, { x: cb.x2 + alley + 0.4, y: Y1 + 0.4, z: 0 }, { x: cb.x1 - alley - 0.4, y: Y1 + 0.4, z: 0 }], "#b9582f");
    poly([{ x: cb.x1 - alley, y: Y0, z: 0 }, { x: cb.x2 + alley, y: Y0, z: 0 }, { x: cb.x2 + alley, y: Y1, z: 0 }, { x: cb.x1 - alley, y: Y1, z: 0 }], "#c8693f");
    // passages de brosse : longues bandes très légères
    for (let i = 0; i < 18; i++) {
      const xs = cb.x1 - alley + ((cb.x2 - cb.x1 + 2 * alley) * (i + 0.5)) / 18;
      line({ x: xs, y: Y0, z: 0 }, { x: xs, y: Y1, z: 0 }, (cb.x2 - cb.x1 + 2 * alley) / 18 * 0.9, i % 2 ? "rgba(255,226,196,.05)" : "rgba(120,45,15,.05)");
    }
    // grains de terre
    const SW = SX1 - SX0;
    const SH = SY1 - SY0;
    for (const sp of SPECKS) {
      const q = proj({ x: SX0 + sp.u * SW, y: SY0 + sp.v * SH, z: 0 });
      if (!q) continue;
      const rr = Math.max(0.5, (F * 0.022 * sp.s) / q.d);
      g.beginPath();
      g.ellipse(q.x, q.y, rr, rr * 0.45, 0, 0, Math.PI * 2);
      g.fillStyle = sp.l ? `rgba(255,224,190,${sp.a})` : `rgba(90,30,10,${sp.a})`;
      g.fill();
    }
    // zones usées : fond de court et autour du T
    for (const yy of [Y0, Y1]) {
      const inward = yy === Y0 ? 1 : -1;
      poly([{ x: XC - 2.6, y: yy, z: 0 }, { x: XC + 2.6, y: yy, z: 0 }, { x: XC + 1.8, y: yy + inward * 1.6, z: 0 }, { x: XC - 1.8, y: yy + inward * 1.6, z: 0 }], "rgba(110,40,12,.12)");
    }
    // lumière : plus claire au centre, plus sombre vers les bords
    {
      const pcn = proj({ x: XC, y: NET_Y, z: 0 });
      const pp = clipPoly(clayQuad);
      if (pcn && pp.length > 2) {
        const rad = (F * 17) / pcn.d;
        const lg = g.createRadialGradient(pcn.x, pcn.y, rad * 0.05, pcn.x, pcn.y, rad);
        lg.addColorStop(0, "rgba(255,230,196,.13)");
        lg.addColorStop(1, "rgba(25,8,0,.34)");
        g.beginPath();
        pp.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
        g.closePath();
        g.fillStyle = lg;
        g.fill();
      }
    }
    // lignes (légèrement ombrées)
    const LW = 0.07;
    const L = "#f4f0e6";
    const lines: [V3, V3][] = [
      [{ x: cb.x1 - alley, y: Y0, z: 0 }, { x: cb.x2 + alley, y: Y0, z: 0 }],
      [{ x: cb.x1 - alley, y: Y1, z: 0 }, { x: cb.x2 + alley, y: Y1, z: 0 }],
      [{ x: cb.x1, y: Y0, z: 0 }, { x: cb.x1, y: Y1, z: 0 }],
      [{ x: cb.x2, y: Y0, z: 0 }, { x: cb.x2, y: Y1, z: 0 }],
      [{ x: cb.x1, y: NET_Y - court.serv, z: 0 }, { x: cb.x2, y: NET_Y - court.serv, z: 0 }],
      [{ x: cb.x1, y: NET_Y + court.serv, z: 0 }, { x: cb.x2, y: NET_Y + court.serv, z: 0 }],
      [{ x: XC, y: NET_Y - court.serv, z: 0 }, { x: XC, y: NET_Y + court.serv, z: 0 }],
      [{ x: XC, y: Y0, z: 0 }, { x: XC, y: Y0 + 0.2, z: 0 }],
      [{ x: XC, y: Y1, z: 0 }, { x: XC, y: Y1 - 0.2, z: 0 }],
    ];
    if (alley) {
      lines.push([{ x: cb.x1 - alley, y: Y0, z: 0 }, { x: cb.x1 - alley, y: Y1, z: 0 }], [{ x: cb.x2 + alley, y: Y0, z: 0 }, { x: cb.x2 + alley, y: Y1, z: 0 }]);
    }
    for (const [a, b] of lines) line(a, b, LW * 1.9, "rgba(60,20,5,.22)");
    for (const [a, b] of lines) line(a, b, LW, L);

    // traces de rebond : un point clair qui reste visible
    for (const b of rally.bounces) {
      if (b.t > tNow) continue;
      const ring: V3[] = [];
      const dot2: V3[] = [];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        ring.push({ x: b.x + Math.cos(a) * 0.24, y: b.y + Math.sin(a) * 0.17, z: 0.002 });
        dot2.push({ x: b.x + Math.cos(a) * 0.14, y: b.y + Math.sin(a) * 0.1, z: 0.003 });
      }
      poly(ring, b.out ? "rgba(120,20,10,.5)" : "rgba(110,40,12,.42)");
      poly(dot2, b.out ? "rgba(255,110,90,.95)" : "rgba(255,248,236,.95)");
    }
    // nuage de poussière juste après un rebond
    for (const b of rally.bounces) {
      const age = (tNow - b.t) / 0.7;
      if (age < 0 || age > 1) continue;
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + b.x;
        const q = proj({ x: b.x + Math.cos(a) * 0.32 * age, y: b.y + Math.sin(a) * 0.22 * age, z: 0.05 + 0.34 * age * (0.6 + (k % 3) * 0.25) });
        if (!q) continue;
        g.beginPath();
        g.arc(q.x, q.y, (F * (0.05 + 0.16 * age)) / q.d, 0, Math.PI * 2);
        g.fillStyle = `rgba(214,140,98,${0.36 * (1 - age)})`;
        g.fill();
      }
    }

    // trajectoire : le trait s'efface peu à peu derrière la balle et disparaît après le rebond
    const col = (w: Who) => (w === "me" ? "#ffb347" : "#7ec8ff");
    const netDepth = (x: number) => proj({ x, y: NET_Y, z: 0.5 })?.d ?? 0;
    const TAIL = 0.6;
    const FADE_B = 0.25;
    let lastB = -1;
    for (const b of rally.bounces) if (b.t <= tNow && b.t > lastB) lastB = b.t;
    const afterB = lastB >= 0 ? tNow - lastB : 0;
    const gone = lastB >= 0 && afterB >= FADE_B;
    const fadeOf = (ts: number) => {
      const age = Math.max(0, 1 - (tNow - ts) / TAIL);
      const kill = lastB >= 0 && ts < lastB ? Math.max(0, 1 - afterB / FADE_B) : 1;
      return age * kill;
    };
    const first = Math.max(1, Math.floor((gone ? lastB : tNow - TAIL) * FPS));
    const drawTrail = (far: boolean) => {
      g.lineCap = "round";
      for (let i = first; i <= idx; i++) {
        const fa = fadeOf(S[i].t);
        if (fa <= 0.02) continue;
        const a = S[i - 1];
        const b = S[i];
        const pa = proj(a);
        const pb = proj(b);
        if (!pa || !pb) continue;
        const isFar = (pa.d + pb.d) / 2 > netDepth((a.x + b.x) / 2);
        if (isFar !== far) continue;
        const wdt = Math.max(1.6, (F * 0.05) / ((pa.d + pb.d) / 2));
        g.beginPath();
        g.moveTo(pa.x, pa.y);
        g.lineTo(pb.x, pb.y);
        g.strokeStyle = col(b.who);
        g.lineWidth = wdt * 2.6;
        g.globalAlpha = 0.18 * fa;
        g.stroke();
        g.lineWidth = wdt;
        g.globalAlpha = 0.95 * fa;
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    // ombre portée de la trajectoire au sol
    g.beginPath();
    let started = false;
    for (let i = Math.max(0, first - 1); i <= idx; i += 2) {
      const q = proj({ x: S[i].x, y: S[i].y, z: 0 });
      if (!q) continue;
      if (!started) {
        g.moveTo(q.x, q.y);
        started = true;
      } else g.lineTo(q.x, q.y);
    }
    g.strokeStyle = "rgba(20,10,5,.26)";
    g.lineWidth = 2;
    g.stroke();

    drawTrail(true);

    // ───────── le filet ─────────
    const nx1 = cb.x1 - 0.91;
    const nx2 = cb.x2 + 0.91;
    const netZ = (x: number) => 0.914 + (1.07 - 0.914) * Math.pow(Math.abs(x - XC) / ((nx2 - nx1) / 2), 2);
    const cols = 30;
    // ombre du filet sur la terre
    poly([{ x: nx1, y: NET_Y + 0.05, z: 0.002 }, { x: nx2, y: NET_Y + 0.05, z: 0.002 }, { x: nx2, y: NET_Y + 0.42, z: 0.002 }, { x: nx1, y: NET_Y + 0.42, z: 0.002 }], "rgba(30,10,0,.16)");
    // voile du filet
    {
      const top: V3[] = [];
      const bot: V3[] = [];
      for (let i = 0; i <= cols; i++) {
        const x = nx1 + ((nx2 - nx1) * i) / cols;
        top.push({ x, y: NET_Y, z: netZ(x) });
        bot.push({ x, y: NET_Y, z: 0 });
      }
      poly([...top, ...bot.reverse()], "rgba(235,235,230,.07)");
    }
    for (let i = 0; i <= cols; i++) {
      const x = nx1 + ((nx2 - nx1) * i) / cols;
      line({ x, y: NET_Y, z: 0.03 }, { x, y: NET_Y, z: netZ(x) }, 0.01, "rgba(18,18,18,.5)");
    }
    for (let j = 1; j <= 9; j++) {
      const fz = j / 9;
      for (let i = 0; i < cols; i++) {
        const x1 = nx1 + ((nx2 - nx1) * i) / cols;
        const x2 = nx1 + ((nx2 - nx1) * (i + 1)) / cols;
        line({ x: x1, y: NET_Y, z: Math.max(0.03, netZ(x1) * fz) }, { x: x2, y: NET_Y, z: Math.max(0.03, netZ(x2) * fz) }, 0.01, "rgba(18,18,18,.45)");
      }
    }
    for (let i = 0; i < cols; i++) {
      const x1 = nx1 + ((nx2 - nx1) * i) / cols;
      const x2 = nx1 + ((nx2 - nx1) * (i + 1)) / cols;
      line({ x: x1, y: NET_Y, z: netZ(x1) - 0.03 }, { x: x2, y: NET_Y, z: netZ(x2) - 0.03 }, 0.07, "#f7f7f2");
      line({ x: x1, y: NET_Y, z: netZ(x1) - 0.07 }, { x: x2, y: NET_Y, z: netZ(x2) - 0.07 }, 0.012, "rgba(0,0,0,.25)");
    }
    // sangle centrale et poteaux
    line({ x: XC, y: NET_Y, z: 0 }, { x: XC, y: NET_Y, z: 0.914 }, 0.05, "#f2f2ee");
    for (const px of [nx1, nx2]) {
      capsule({ x: px, y: NET_Y, z: 0 }, { x: px, y: NET_Y, z: 1.07 }, 0.1, 0.09, "#3a3f46");
      capsule({ x: px, y: NET_Y, z: 1.07 }, { x: px, y: NET_Y, z: 1.1 }, 0.12, 0.12, "#c9ced6");
    }

    // ───────── les joueurs ─────────
    const SKIN = "#dfb18a";
    const drawPlayer = (who: Who) => {
      const fwd = who === "me" ? -1 : 1; // sens du filet
      const side = who === "me" ? 1 : -1; // côté du bras qui frappe
      const s = who === "me" ? 0.84 : 0.97;
      const shirt = who === "me" ? "#e08a2e" : "#2f6fa8";
      const shirtDark = who === "me" ? "#b8671a" : "#1f5384";
      const shorts = who === "me" ? "#243a63" : "#ecebe6";
      const hair = who === "me" ? "#3a281c" : "#1f1a17";
      const raw = playerAt(who, rally, court, point.s, tNow);
      const tA = Math.max(0, tNow - 0.06);
      const tB = Math.min(rally.dur, tNow + 0.06);
      const pA = playerAt(who, rally, court, point.s, tA);
      const pB = playerAt(who, rally, court, point.s, tB);
      const mvx = pB.x - pA.x;
      const mvy = pB.y - pA.y;
      const mlen = Math.hypot(mvx, mvy) || 1;
      const mx = mvx / mlen;
      const my = mvy / mlen;
      const spd = Math.hypot(mvx, mvy) / Math.max(0.01, tB - tA);
      const run = Math.min(1, spd / 2.2);
      const bx = raw.x - side * 0.6;
      const by = raw.y - fwd * 0.1;
      // frappe la plus proche dans le temps
      let c: (typeof rally.contacts)[number] | null = null;
      let best = 99;
      for (const k of rally.contacts) {
        if (k.who !== who) continue;
        const d = Math.abs(k.t - tNow);
        if (d < best) {
          best = d;
          c = k;
        }
      }
      const dt = c ? tNow - c.t : 9;
      const serve = !!c && c.z > 2.0;
      const vlly = !!c && !!c.volley && !serve; // volée : geste court, raquette devant soi
      const bell = c ? Math.max(0, 1 - Math.abs(dt) / 0.3) : 0;
      const lift = serve ? 0.14 * bell : 0;
      const dip = c ? Math.min(0.4, Math.max(0, (0.95 - c.z) * 0.5)) * bell * s : 0;
      // position d'attente : un peu fléchi, léger rebond ; en course : plus bas et penché
      const ready = (1 - run) * (c && Math.abs(dt) < 0.9 ? 1 : 0.6);
      const hipZ = 0.95 * s - dip + lift - 0.05 * s * ready * (0.6 + 0.4 * Math.sin(tNow * 9)) - 0.04 * s * run;
      const shZ = hipZ + 0.53 * s;
      // ombres au sol (deux couches pour l'adoucir)
      for (const [rx, ry, al] of [[0.62, 0.4, 0.12], [0.42, 0.27, 0.2]] as const) {
        const shp: V3[] = [];
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          shp.push({ x: bx + 0.12 + Math.cos(a) * rx, y: by + Math.sin(a) * ry, z: 0.004 });
        }
        poly(shp, `rgba(0,0,0,${al})`);
      }
      // trajet de la raquette : repos → préparation → frappe → accompagnement
      const R: V3 = { x: bx + side * 0.35, y: by + fwd * 0.4, z: 0.95 * s + 0.1 };
      const P0: V3 = vlly ? { x: bx + side * 0.45, y: by + fwd * 0.05, z: Math.max(0.9 * s, (c ? c.z : 1) + 0.08) } : serve ? { x: bx + side * 0.1, y: by - fwd * 0.3, z: 1.25 * s } : { x: bx + side * 0.6, y: by - fwd * 0.6, z: 1.0 * s };
      const C: V3 = c ? { x: c.x, y: c.y, z: c.z } : R;
      const Fi: V3 = vlly ? { x: bx + side * 0.12, y: by + fwd * 0.6, z: Math.max(0.8 * s, (c ? c.z : 1) - 0.12) } : serve ? { x: bx - side * 0.4, y: by + fwd * 0.5, z: 0.9 * s } : { x: bx - side * 0.3, y: by + fwd * 0.4, z: 1.6 * s };
      let head: V3 = R;
      let q = 0;
      if (c) {
        if (dt >= -0.55 && dt < -0.2) {
          const e = smooth((dt + 0.55) / 0.35);
          head = lerp3(R, P0, e);
          q = -e;
        } else if (dt >= -0.2 && dt < 0) {
          const e = (dt + 0.2) / 0.2;
          head = lerp3(P0, C, e * e);
          q = -(1 - e * e);
        } else if (dt >= 0 && dt < 0.35) {
          const e = smooth(dt / 0.35);
          head = lerp3(C, Fi, e);
          q = e;
        } else if (dt >= 0.35 && dt < 0.7) {
          const e = smooth((dt - 0.35) / 0.35);
          head = lerp3(Fi, R, e);
          q = 1 - e;
        }
      }
      // épaules : tournent en préparation, s'ouvrent à l'accompagnement
      const th = q < 0 ? -q * 0.9 : -q * 0.7;
      const N: V3 = { x: bx + mx * 0.17 * run, y: by + my * 0.17 * run + fwd * 0.03, z: shZ };
      const sw = 0.2 * s;
      const rs: V3 = { x: N.x + side * sw * Math.cos(th), y: N.y - fwd * sw * Math.sin(th), z: N.z - 0.03 * s };
      const ls: V3 = { x: N.x - side * sw * Math.cos(th), y: N.y + fwd * sw * Math.sin(th), z: N.z - 0.03 * s };
      const hw = 0.105 * s;
      const hr: V3 = { x: bx + side * hw, y: by, z: hipZ };
      const hl: V3 = { x: bx - side * hw, y: by, z: hipZ };
      const wr: V3 = { x: (rs.x + hr.x) / 2 - side * 0.01, y: (rs.y + hr.y) / 2, z: (rs.z + hr.z) / 2 };
      const wl: V3 = { x: (ls.x + hl.x) / 2 + side * 0.01, y: (ls.y + hl.y) / 2, z: (ls.z + hl.z) / 2 };
      // vers quoi regarde le joueur, par rapport à la caméra (face, dos ou profil)
      const ex = cam.eye.x - bx;
      const ey = cam.eye.y - by;
      const cf = (fwd * ey) / (Math.hypot(ex, ey) || 1); // 1 = de face, -1 = de dos
      const pFa = proj({ x: bx, y: by, z: shZ });
      const pFb = proj({ x: bx, y: by + fwd * 0.4, z: shZ });
      const faceSx = pFa && pFb ? Math.sign(pFb.x - pFa.x) || 1 : 1;
      // jambes : foulée selon la distance parcourue
      const ph = (raw.x * 0.9 + raw.y * 1.1) * 2.4;
      const amp = 0.42 * run;
      const foot = (sg: number): V3 => {
        const p2 = ph + (sg > 0 ? 0 : Math.PI);
        return { x: bx + sg * 0.15 * s + mx * Math.sin(p2) * amp, y: by + my * Math.sin(p2) * amp - fwd * 0.02, z: 0.05 + lift + Math.max(0, Math.cos(p2)) * 0.16 * run };
      };
      const frt = foot(side);
      const flt = foot(-side);
      const knee = (hip: V3, ft: V3, sg: number): V3 => ({ x: (hip.x + ft.x) / 2 + sg * 0.04 * s, y: (hip.y + ft.y) / 2 + fwd * (0.1 * s + dip * 0.5 + 0.05 * run), z: (hip.z + ft.z) / 2 + 0.02 });
      const kr = knee(hr, frt, side);
      const kl = knee(hl, flt, -side);
      const leg = (hip: V3, kn: V3, ft: V3) => {
        const mid = lerp3(hip, kn, 0.6);
        const calf = lerp3(kn, ft, 0.35);
        const sock = lerp3(kn, ft, 0.82);
        capsule(kn, calf, 0.105 * s, 0.115 * s, SKIN); // mollet
        capsule(calf, sock, 0.115 * s, 0.075 * s, SKIN);
        capsule(sock, ft, 0.08 * s, 0.08 * s, "#f4f4f0"); // chaussette
        capsule(hip, mid, 0.19 * s, 0.16 * s, shorts);
        capsule(mid, kn, 0.15 * s, 0.11 * s, SKIN); // cuisse sous le short
        const toe: V3 = { x: ft.x, y: ft.y + fwd * 0.2, z: ft.z + 0.015 };
        capsule({ x: ft.x, y: ft.y, z: ft.z + 0.05 }, toe, 0.1 * s, 0.085 * s, "#fafaf6"); // chaussure
        capsule({ x: ft.x, y: ft.y, z: ft.z + 0.012 }, { x: toe.x, y: toe.y, z: toe.z - 0.012 }, 0.105 * s, 0.09 * s, who === "me" ? "#e08a2e" : "#2f6fa8"); // semelle
        // ombre de contact du pied
        const pfoot = proj({ x: ft.x, y: ft.y, z: 0.002 });
        if (pfoot) {
          g.beginPath();
          g.ellipse(pfoot.x, pfoot.y, (F * 0.16) / pfoot.d, (F * 0.06) / pfoot.d, 0, 0, Math.PI * 2);
          g.fillStyle = "rgba(0,0,0,.28)";
          g.fill();
        }
      };
      leg(side > 0 ? hl : hr, side > 0 ? kl : kr, side > 0 ? flt : frt);
      // bras libre : il balance en courant
      const gx = Math.max(0, -q);
      const swing = Math.sin(ph + Math.PI) * 0.2 * run;
      const lh: V3 = { x: N.x - side * 0.28 * s + mx * swing, y: N.y + fwd * (0.3 + 0.28 * gx) * s + my * swing, z: N.z - (0.28 - 0.16 * gx) * s };
      const le: V3 = { x: (ls.x + lh.x) / 2 - side * 0.06, y: (ls.y + lh.y) / 2, z: (ls.z + lh.z) / 2 - 0.1 * s };
      const lme = lerp3(ls, le, 0.7);
      capsule(ls, lme, 0.11 * s, 0.095 * s, shirt); // manche
      capsule(lme, le, 0.08 * s, 0.07 * s, SKIN);
      capsule(le, lh, 0.07 * s, 0.055 * s, SKIN);
      capsule(lerp3(le, lh, 0.8), lh, 0.06 * s, 0.06 * s, "#f4f4f0"); // bracelet éponge
      { const pLh = proj(lh); if (pLh) { g.beginPath(); g.arc(pLh.x, pLh.y, Math.max(1.2, (F * 0.045 * s) / pLh.d), 0, Math.PI * 2); g.fillStyle = SKIN; g.fill(); } }
      // jambe avant (celle côté raquette), puis le tronc
      leg(side > 0 ? hr : hl, side > 0 ? kr : kl, side > 0 ? frt : flt);
      const torsoPts = [rs, ls, wl, hl, hr, wr].map(proj);
      if (torsoPts.every((p) => p)) {
        const tp = torsoPts as { x: number; y: number }[];
        const minX = Math.min(...tp.map((p) => p.x));
        const maxX = Math.max(...tp.map((p) => p.x));
        const gr = g.createLinearGradient(minX, 0, maxX + 0.01, 0);
        gr.addColorStop(0, tone(shirt, 1.1));
        gr.addColorStop(0.5, shirt);
        gr.addColorStop(1, shirtDark);
        g.beginPath();
        tp.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.closePath();
        g.fillStyle = gr;
        g.fill();
        g.lineWidth = 0.8;
        g.strokeStyle = "rgba(0,0,0,.16)";
        g.stroke();
        // bandes sur les côtés du maillot et col
        const sideLine = (a: V3, b: V3) => line(a, b, 0.018 * s, who === "me" ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.7)");
        sideLine(lerp3(rs, ls, 0.12), lerp3(hr, hl, 0.12));
        sideLine(lerp3(rs, ls, 0.88), lerp3(hr, hl, 0.88));
        if (cf > 0.2) {
          const nl = proj({ x: N.x - side * 0.05, y: N.y, z: N.z + 0.04 });
          const nr = proj({ x: N.x + side * 0.05, y: N.y, z: N.z + 0.04 });
          const nb = proj({ x: N.x, y: N.y, z: N.z - 0.1 * s });
          if (nl && nr && nb) {
            g.beginPath();
            g.moveTo(nl.x, nl.y);
            g.lineTo(nr.x, nr.y);
            g.lineTo(nb.x, nb.y);
            g.closePath();
            g.fillStyle = SKIN;
            g.fill();
          }
        } else if (cf < -0.2) {
          line(lerp3(rs, ls, 0.1), lerp3(rs, ls, 0.9), 0.025 * s, "rgba(0,0,0,.18)"); // empiècement du dos
        }
      }
      capsule(hl, hr, 0.1 * s, 0.1 * s, shorts);
      line(lerp3(hl, hr, 0.0), lerp3(hl, hr, 1.0), 0.02 * s, "rgba(255,255,255,.35)"); // ceinture
      capsule({ x: N.x, y: N.y, z: N.z - 0.01 }, { x: N.x, y: N.y, z: N.z + 0.1 * s }, 0.085 * s, 0.075 * s, SKIN);
      // tête : de face (visage), de dos (cheveux) ou de profil
      const H: V3 = { x: N.x, y: N.y + fwd * 0.02, z: N.z + 0.2 * s };
      const ph0 = proj(H);
      if (ph0) {
        const hr0 = (F * 0.105 * s) / ph0.d;
        const hg = g.createRadialGradient(ph0.x - hr0 * 0.3, ph0.y - hr0 * 0.35, hr0 * 0.1, ph0.x, ph0.y, hr0 * 1.1);
        hg.addColorStop(0, tone(SKIN, 1.08));
        hg.addColorStop(1, tone(SKIN, 0.82));
        g.beginPath();
        g.arc(ph0.x, ph0.y, hr0, 0, Math.PI * 2);
        g.fillStyle = hg;
        g.fill();
        if (cf < -0.35) {
          // de dos : les cheveux couvrent la tête, une oreille de chaque côté
          g.beginPath();
          g.arc(ph0.x, ph0.y - hr0 * 0.04, hr0 * 1.03, 0, Math.PI * 2);
          g.fillStyle = hair;
          g.fill();
          for (const ex2 of [-1, 1]) {
            g.beginPath();
            g.ellipse(ph0.x + ex2 * hr0 * 1.0, ph0.y + hr0 * 0.1, hr0 * 0.13, hr0 * 0.2, 0, 0, Math.PI * 2);
            g.fillStyle = tone(SKIN, 0.92);
            g.fill();
          }
          g.beginPath();
          g.arc(ph0.x, ph0.y + hr0 * 0.55, hr0 * 0.42, 0, Math.PI, false);
          g.fillStyle = tone(hair, 1.2);
          g.fill();
        } else if (cf > 0.35) {
          // de face : cheveux sur le dessus, deux yeux, nez
          g.beginPath();
          g.arc(ph0.x, ph0.y - hr0 * 0.05, hr0 * 1.04, Math.PI * 1.02, Math.PI * 1.98);
          g.lineTo(ph0.x + hr0 * 0.95, ph0.y - hr0 * 0.1);
          g.quadraticCurveTo(ph0.x, ph0.y - hr0 * 0.55, ph0.x - hr0 * 0.95, ph0.y - hr0 * 0.1);
          g.closePath();
          g.fillStyle = hair;
          g.fill();
          if (who === "opp") {
            // casquette blanche avec visière
            g.beginPath();
            g.arc(ph0.x, ph0.y - hr0 * 0.1, hr0 * 1.08, Math.PI, Math.PI * 2);
            g.closePath();
            g.fillStyle = "#f4f4ee";
            g.fill();
            g.beginPath();
            g.ellipse(ph0.x, ph0.y - hr0 * 0.12, hr0 * 1.1, hr0 * 0.28, 0, 0, Math.PI);
            g.fillStyle = "#cfd2d6";
            g.fill();
          }
          g.fillStyle = "#2a1c14";
          for (const ex2 of [-1, 1]) {
            g.beginPath();
            g.arc(ph0.x + ex2 * hr0 * 0.34, ph0.y + hr0 * 0.1, Math.max(0.7, hr0 * 0.07), 0, Math.PI * 2);
            g.fill();
          }
          g.beginPath();
          g.moveTo(ph0.x, ph0.y + hr0 * 0.14);
          g.lineTo(ph0.x - hr0 * 0.07, ph0.y + hr0 * 0.4);
          g.lineTo(ph0.x + hr0 * 0.07, ph0.y + hr0 * 0.4);
          g.closePath();
          g.fillStyle = tone(SKIN, 0.86);
          g.fill();
        } else {
          // profil : cheveux à l'arrière, nez et visage du côté où il regarde
          g.beginPath();
          g.arc(ph0.x - faceSx * hr0 * 0.12, ph0.y - hr0 * 0.04, hr0 * 1.03, faceSx > 0 ? Math.PI * 0.45 : -Math.PI * 0.45 - Math.PI * 0.1, faceSx > 0 ? Math.PI * 1.55 : Math.PI * 0.55 + Math.PI * 0.1, faceSx < 0);
          g.closePath();
          g.fillStyle = hair;
          g.fill();
          g.beginPath();
          g.arc(ph0.x + faceSx * hr0 * 1.02, ph0.y + hr0 * 0.12, hr0 * 0.16, 0, Math.PI * 2);
          g.fillStyle = tone(SKIN, 0.95);
          g.fill();
          g.beginPath();
          g.arc(ph0.x + faceSx * hr0 * 0.5, ph0.y + hr0 * 0.04, Math.max(0.7, hr0 * 0.07), 0, Math.PI * 2);
          g.fillStyle = "#2a1c14";
          g.fill();
          if (who === "opp") {
            g.beginPath();
            g.arc(ph0.x, ph0.y - hr0 * 0.1, hr0 * 1.08, Math.PI, Math.PI * 2);
            g.fillStyle = "#f4f4ee";
            g.fill();
            g.beginPath();
            g.ellipse(ph0.x + faceSx * hr0 * 0.95, ph0.y - hr0 * 0.12, hr0 * 0.5, hr0 * 0.12, 0, 0, Math.PI * 2);
            g.fillStyle = "#cfd2d6";
            g.fill();
          }
        }
      }
      // bras de frappe + raquette
      let hu = norm3(sub3(head, rs));
      let hand: V3 = { x: head.x - hu.x * 0.5, y: head.y - hu.y * 0.5, z: head.z - hu.z * 0.5 };
      const armL = 0.7 * s;
      const dh = Math.hypot(hand.x - rs.x, hand.y - rs.y, hand.z - rs.z);
      if (dh > armL) {
        const dd = norm3(sub3(hand, rs));
        hand = { x: rs.x + dd.x * armL, y: rs.y + dd.y * armL, z: rs.z + dd.z * armL };
        hu = norm3(sub3(head, hand));
        head = { x: hand.x + hu.x * 0.5, y: hand.y + hu.y * 0.5, z: hand.z + hu.z * 0.5 };
      }
      const el: V3 = { x: (rs.x + hand.x) / 2 + side * 0.07, y: (rs.y + hand.y) / 2, z: (rs.z + hand.z) / 2 - 0.12 * s };
      const rme = lerp3(rs, el, 0.7);
      capsule(rs, rme, 0.11 * s, 0.095 * s, shirt);
      capsule(rme, el, 0.08 * s, 0.07 * s, SKIN);
      capsule(el, hand, 0.07 * s, 0.055 * s, SKIN);
      capsule(lerp3(el, hand, 0.78), hand, 0.06 * s, 0.06 * s, "#f4f4f0");
      // manche de la raquette (grip) puis tamis
      const butt: V3 = { x: hand.x - hu.x * 0.09, y: hand.y - hu.y * 0.09, z: hand.z - hu.z * 0.09 };
      const throat: V3 = { x: hand.x + hu.x * 0.26, y: hand.y + hu.y * 0.26, z: hand.z + hu.z * 0.26 };
      capsule(butt, throat, 0.042, 0.03, "#2a2c31"); // manche
      capsule(butt, lerp3(butt, throat, 0.55), 0.048, 0.044, who === "me" ? "#f1d27a" : "#f4f4ee"); // grip
      capsule(lerp3(butt, throat, 0.5), lerp3(butt, throat, 0.6), 0.05, 0.05, "#16181c"); // bande du grip
      { const pH = proj(hand); if (pH) { g.beginPath(); g.arc(pH.x, pH.y, Math.max(1.4, (F * 0.05 * s) / pH.d), 0, Math.PI * 2); g.fillStyle = SKIN; g.fill(); } }
      const top: V3 = { x: head.x + hu.x * 0.3, y: head.y + hu.y * 0.3, z: head.z + hu.z * 0.3 };
      const pt1 = proj(throat);
      const pt2 = proj(top);
      const pHd = proj(head);
      if (pt1 && pt2 && pHd) {
        const ang = Math.atan2(pt2.y - pt1.y, pt2.x - pt1.x);
        const lenPx = Math.hypot(pt2.x - pt1.x, pt2.y - pt1.y);
        const majR = Math.max(4, lenPx / 2);
        // le tamis est vu de face ou de chant selon l'orientation du plan de frappe
        const face = Math.max(0.35, Math.abs(cf) * 0.5 + 0.5);
        const minR = Math.max(3, ((F * 0.17) / pHd.d) * face);
        const fw = Math.max(2, (F * 0.034) / pHd.d);
        const frame = who === "me" ? "#e08a2e" : "#3f86c6";
        g.save();
        g.translate((pt1.x + pt2.x) / 2, (pt1.y + pt2.y) / 2);
        g.rotate(ang);
        // cordage : fond léger puis mailles
        g.beginPath();
        g.ellipse(0, 0, majR, minR, 0, 0, Math.PI * 2);
        g.fillStyle = "rgba(246,246,238,.2)";
        g.fill();
        g.save();
        g.clip();
        g.lineWidth = 0.7;
        g.strokeStyle = "rgba(255,255,255,.6)";
        const nn = 6;
        for (let k = -nn; k <= nn; k++) {
          g.beginPath();
          g.moveTo(-majR, (k * minR) / nn);
          g.lineTo(majR, (k * minR) / nn);
          g.stroke();
          g.beginPath();
          g.moveTo((k * majR) / nn, -minR);
          g.lineTo((k * majR) / nn, minR);
          g.stroke();
        }
        g.restore();
        // cadre épais : ombre, couleur, reflet
        g.beginPath();
        g.ellipse(0, 0, majR, minR, 0, 0, Math.PI * 2);
        g.strokeStyle = "#15171b";
        g.lineWidth = fw + 1.4;
        g.stroke();
        g.strokeStyle = frame;
        g.lineWidth = fw;
        g.stroke();
        g.beginPath();
        g.ellipse(0, -fw * 0.18, majR - fw * 0.1, minR - fw * 0.1, 0, Math.PI * 1.1, Math.PI * 1.85);
        g.strokeStyle = "rgba(255,255,255,.55)";
        g.lineWidth = Math.max(0.8, fw * 0.25);
        g.stroke();
        // cœur de la raquette : deux branches en V entre le manche et le tamis
        g.strokeStyle = "#15171b";
        g.lineWidth = Math.max(1.6, fw * 0.8);
        g.beginPath();
        g.moveTo(-majR - lenPx * 0.1, 0);
        g.lineTo(-majR * 0.88, -minR * 0.5);
        g.moveTo(-majR - lenPx * 0.1, 0);
        g.lineTo(-majR * 0.88, minR * 0.5);
        g.stroke();
        g.restore();
      }
    };
    // le joueur le plus loin d'abord
    const order: Who[] = (proj({ x: XC, y: 23.77, z: 1 })?.d ?? 0) > (proj({ x: XC, y: 0, z: 1 })?.d ?? 0) ? ["me", "opp"] : ["opp", "me"];
    order.forEach(drawPlayer);

    drawTrail(false);

    // ───────── la balle ─────────
    const ps = proj({ x: cur.x, y: cur.y, z: 0 });
    if (ps) {
      const sr = (F * (0.17 + cur.z * 0.04)) / ps.d;
      const sg = g.createRadialGradient(ps.x, ps.y, 0, ps.x, ps.y, sr);
      sg.addColorStop(0, `rgba(0,0,0,${Math.max(0.2, 0.55 - cur.z * 0.1)})`);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      g.save();
      g.translate(ps.x, ps.y);
      g.scale(1, 0.5);
      g.beginPath();
      g.arc(0, 0, sr, 0, Math.PI * 2);
      g.fillStyle = sg;
      g.fill();
      g.restore();
    }
    // léger flou de mouvement : quelques positions juste derrière
    for (let k = 4; k >= 1; k--) {
      const j = idx - k * 2;
      if (j < first) continue;
      const pq = proj(S[j]);
      if (!pq) continue;
      g.beginPath();
      g.arc(pq.x, pq.y, Math.max(2, (F * BALL_R * 2.2) / pq.d), 0, Math.PI * 2);
      g.fillStyle = `rgba(228,248,70,${0.13 - k * 0.02})`;
      g.fill();
    }
    const pbll = proj(cur);
    if (pbll) {
      const r = Math.max(2.5, (F * BALL_R * 2.4) / pbll.d);
      let squash = 1;
      for (const b of rally.bounces) {
        const dd = Math.abs(tNow - b.t);
        if (dd < 0.035) squash = Math.min(squash, 0.72 + 0.28 * (dd / 0.035));
      }
      const halo = g.createRadialGradient(pbll.x, pbll.y, r * 0.6, pbll.x, pbll.y, r * 2.1);
      halo.addColorStop(0, "rgba(235,255,90,.28)");
      halo.addColorStop(1, "rgba(235,255,90,0)");
      g.beginPath();
      g.arc(pbll.x, pbll.y, r * 2.1, 0, Math.PI * 2);
      g.fillStyle = halo;
      g.fill();
      g.save();
      g.translate(pbll.x, pbll.y);
      g.scale(1 + (1 - squash) * 0.5, squash);
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.clip();
      const gr = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.05);
      gr.addColorStop(0, "#f6ff9a");
      gr.addColorStop(0.55, "#d3e631");
      gr.addColorStop(1, "#8da70f");
      g.fillStyle = gr;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.rotate(tNow * 26);
      g.beginPath();
      g.arc(-r * 0.62, 0, r * 0.95, -1.05, 1.05);
      g.strokeStyle = "rgba(255,255,255,.92)";
      g.lineWidth = Math.max(0.8, r * 0.17);
      g.stroke();
      g.beginPath();
      g.arc(r * 0.62, 0, r * 0.95, Math.PI - 1.05, Math.PI + 1.05);
      g.stroke();
      g.restore();
      g.beginPath();
      g.arc(pbll.x, pbll.y, r, 0, Math.PI * 2);
      g.lineWidth = 0.8;
      g.strokeStyle = "rgba(40,50,0,.55)";
      g.stroke();
    }
  }, [rally, tNow, camId, size, cb.x1, cb.x2, cb.y0, cb.y1, court, point.s]);

  if (!rally) return <p className="text-sm text-muted">Pas de trajectoire enregistrée pour ce point (service raté, ou match noté avant cette option).</p>;
  const idx = Math.max(0, Math.min(rally.samples.length - 1, Math.floor(tNow * FPS)));
  const cur = rally.samples[idx];
  const who = cur.who === "me" ? names.me : names.opp;
  const done = tNow >= rally.dur - 0.01;
  return (
    <div ref={wrap} className="w-full">
      <div className="mb-2 flex flex-wrap gap-1.5">
        {Object.entries(CAMS).map(([id, c]) => (
          <button key={id} type="button" aria-pressed={camId === id} onClick={() => setCamId(id)} className={"min-h-10 rounded-full border px-3 text-sm " + (camId === id ? "border-ink bg-ink text-white" : "border-line bg-white")}>{c.label}</button>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-lg border border-line">
        <canvas ref={cv} style={{ width: size.w, height: size.h, display: "block" }} role="img" aria-label="Échange vu en trois dimensions : la balle et sa trajectoire" />
        <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/55 px-2 py-1 text-xs text-white">
          Balle {cur.ball + 1} · {who}
        </div>
        {talk && lineIdx >= 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-stretch bg-black/75 text-white" aria-live="polite">
            <div className="flex shrink-0 flex-col justify-center px-2 py-1 text-[11px] font-semibold uppercase leading-tight" style={{ background: COMMENTATORS[lines[lineIdx].voice].color }}>
              🎙️ {COMMENTATORS[lines[lineIdx].voice].name}
            </div>
            <div className="min-w-0 px-2 py-1.5 text-sm leading-snug">{lines[lineIdx].text}</div>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" aria-pressed={talk} className={"min-h-10 rounded border px-3 " + (talk ? "border-ink bg-ink text-white" : "border-line bg-white")} onClick={() => { const v = !talk; setTalk(v); if (!v) speech?.cancel(); try { localStorage.setItem("cc-commentaires", v ? "oui" : "non"); } catch { /* ignoré */ } }}>
          🎙️ Commentateurs : {talk ? "oui" : "non"}
        </button>
        {talk && hasVoice && (
          <button type="button" aria-pressed={voice} className={"min-h-10 rounded border px-3 " + (voice ? "border-ink bg-ink text-white" : "border-line bg-white")} onClick={() => { const v = !voice; setVoice(v); speech?.cancel(); try { localStorage.setItem("cc-voix", v ? "oui" : "non"); } catch { /* ignoré */ } }}>
            🔊 Voix : {voice ? "oui" : "non"}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className="min-h-11 rounded-lg border-2 border-ink bg-ink px-4 text-sm font-medium text-white" onClick={() => { if (done) { speech?.cancel(); tRef.current = 0; setTNow(0); } setPlaying(!playing || done); }}>
          {done ? "↻ Revoir" : playing ? "⏸ Pause" : "▶ Lecture"}
        </button>
        {[0.25, 0.5, 1].map((s) => (
          <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} className={"min-h-10 rounded border px-2.5 text-sm " + (speed === s ? "border-ink bg-ink text-white" : "border-line bg-white")}>
            {s === 1 ? "Réel" : s === 0.5 ? "Ralenti" : "Très lent"}
          </button>
        ))}
      </div>
      <input
        type="range"
        aria-label="Avancer dans l'échange"
        className="mt-2 w-full"
        min={0}
        max={Math.round(rally.dur * 1000)}
        value={Math.round(tNow * 1000)}
        onChange={(e) => { setPlaying(false); tRef.current = Number(e.target.value) / 1000; setTNow(tRef.current); }}
      />
      <p className="mt-1 text-xs text-muted">
        Trait orange : balles de {names.me}. Trait bleu : balles de l'adversaire. Les ronds blancs sont les rebonds ({rally.ends === "net" ? "la balle finit dans le filet" : rally.ends === "out" ? "la dernière balle sort" : "la dernière balle n'est pas retournée"}).
      </p>
    </div>
  );
}
