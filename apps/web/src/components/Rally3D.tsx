import { useEffect, useMemo, useRef, useState } from "react";
import { NET_Y, XC, courtBox, courtOf, type Point, type Setup, type Who } from "../matchStats";
import { BALL_R, FPS, build, playerAt, type Rally } from "../rally3d";

type V3 = { x: number; y: number; z: number };
type Cam = { eye: V3; target: V3; fov: number };

// Monde : x = largeur du court, y = longueur (comme à l'écran), z = hauteur. On passe en (x, -y, z) pour avoir un repère direct.
const W = (p: V3): V3 => ({ x: p.x, y: -p.y, z: p.z });
const CAMS: Record<string, { label: string; cam: Cam }> = {
  tribune: { label: "Tribune", cam: { eye: { x: XC + 15, y: NET_Y, z: 3.4 }, target: { x: XC, y: NET_Y, z: 0.4 }, fov: 84 } },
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

  useEffect(() => {
    tRef.current = 0;
    setTNow(0);
    setPlaying(true);
  }, [rally]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.max(280, Math.round(el.clientWidth));
      setSize({ w, h: Math.round(Math.min(window.innerHeight * 0.62, w * (camId === "tribune" ? 0.7 : 0.85))) });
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
      const dt = Math.min(0.05, (now - last) / 1000);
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
    const cam = CAMS[camId].cam;
    const B = basis(cam);
    const F = size.w / 2 / Math.tan((cam.fov * Math.PI) / 360);
    const cx = size.w / 2;
    const cy = size.h / 2;
    const proj = (p: V3) => {
      const q = W(p);
      const v = { x: q.x - B.e.x, y: q.y - B.e.y, z: q.z - B.e.z };
      const d = dot(v, B.f);
      if (d < 0.2) return null;
      return { x: cx + (F * dot(v, B.r)) / d, y: cy - (F * dot(v, B.u)) / d, d };
    };
    const poly = (pts: V3[], fill: string) => {
      const pp = pts.map(proj);
      if (pp.some((q) => !q)) return;
      g.beginPath();
      pp.forEach((q, i) => (i ? g.lineTo(q!.x, q!.y) : g.moveTo(q!.x, q!.y)));
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    };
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
    // fond : bulle sombre
    const sky = g.createLinearGradient(0, 0, 0, size.h);
    sky.addColorStop(0, "#232a36");
    sky.addColorStop(0.55, "#3a4150");
    sky.addColorStop(1, "#2a2f3a");
    g.fillStyle = sky;
    g.fillRect(0, 0, size.w, size.h);
    // sol autour et court
    const Y0 = cb.y0;
    const Y1 = cb.y1;
    poly([{ x: -14, y: -22, z: 0 }, { x: 25, y: -22, z: 0 }, { x: 25, y: 46, z: 0 }, { x: -14, y: 46, z: 0 }], "#6e3a24");
    const alley = court.wid > 7 ? 1.37 : 0;
    poly([{ x: cb.x1 - alley - 3, y: Y0 - 5, z: 0 }, { x: cb.x2 + alley + 3, y: Y0 - 5, z: 0 }, { x: cb.x2 + alley + 3, y: Y1 + 5, z: 0 }, { x: cb.x1 - alley - 3, y: Y1 + 5, z: 0 }], "#a8512f");
    poly([{ x: cb.x1 - alley, y: Y0, z: 0 }, { x: cb.x2 + alley, y: Y0, z: 0 }, { x: cb.x2 + alley, y: Y1, z: 0 }, { x: cb.x1 - alley, y: Y1, z: 0 }], "#c8643c");
    // bandes de terre pour la texture
    for (let i = 0; i < 10; i++) {
      const ya = Y0 + ((Y1 - Y0) * i) / 10;
      const yb = Y0 + ((Y1 - Y0) * (i + 1)) / 10;
      if (i % 2) poly([{ x: cb.x1 - alley, y: ya, z: 0 }, { x: cb.x2 + alley, y: ya, z: 0 }, { x: cb.x2 + alley, y: yb, z: 0 }, { x: cb.x1 - alley, y: yb, z: 0 }], "rgba(120,50,20,.10)");
    }
    // lignes
    const LW = 0.07;
    const L = "#f3efe6";
    const xa = cb.x1 - alley, xb = cb.x2 + alley;
    line({ x: xa, y: Y0, z: 0 }, { x: xb, y: Y0, z: 0 }, LW, L);
    line({ x: xa, y: Y1, z: 0 }, { x: xb, y: Y1, z: 0 }, LW, L);
    line({ x: cb.x1, y: Y0, z: 0 }, { x: cb.x1, y: Y1, z: 0 }, LW, L);
    line({ x: cb.x2, y: Y0, z: 0 }, { x: cb.x2, y: Y1, z: 0 }, LW, L);
    if (alley) {
      line({ x: xa, y: Y0, z: 0 }, { x: xa, y: Y1, z: 0 }, LW, L);
      line({ x: xb, y: Y0, z: 0 }, { x: xb, y: Y1, z: 0 }, LW, L);
    }
    line({ x: cb.x1, y: NET_Y - court.serv, z: 0 }, { x: cb.x2, y: NET_Y - court.serv, z: 0 }, LW, L);
    line({ x: cb.x1, y: NET_Y + court.serv, z: 0 }, { x: cb.x2, y: NET_Y + court.serv, z: 0 }, LW, L);
    line({ x: XC, y: NET_Y - court.serv, z: 0 }, { x: XC, y: NET_Y + court.serv, z: 0 }, LW, L);
    line({ x: XC, y: Y0, z: 0 }, { x: XC, y: Y0 + 0.2, z: 0 }, LW, L);
    line({ x: XC, y: Y1, z: 0 }, { x: XC, y: Y1 - 0.2, z: 0 }, LW, L);

    // rebonds déjà passés
    for (const b of rally.bounces) {
      if (b.t > tNow) continue;
      const pts: V3[] = [];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        pts.push({ x: b.x + Math.cos(a) * 0.2, y: b.y + Math.sin(a) * 0.2, z: 0.002 });
      }
      poly(pts, b.out ? "rgba(255,80,60,.75)" : "rgba(255,255,255,.7)");
    }

    // trajectoire jusqu'à t
    const idx = Math.min(rally.samples.length - 1, Math.floor(tNow * FPS));
    const S = rally.samples;
    const col = (w: Who) => (w === "me" ? "#ffb347" : "#7ec8ff");
    const netDepth = (x: number) => proj({ x, y: NET_Y, z: 0.5 })?.d ?? 0;
    // le trait s'efface peu à peu derrière la balle, et disparaît juste après le rebond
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
        g.beginPath();
        g.moveTo(pa.x, pa.y);
        g.lineTo(pb.x, pb.y);
        g.strokeStyle = col(b.who);
        g.lineWidth = Math.max(1.6, (F * 0.05) / ((pa.d + pb.d) / 2));
        g.globalAlpha = 0.95 * fa;
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    // ombre portée de la trajectoire au sol (donne la profondeur)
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
    g.strokeStyle = "rgba(20,10,5,.28)";
    g.lineWidth = 2;
    g.stroke();

    drawTrail(true);

    // filet
    const nx1 = cb.x1 - 0.91;
    const nx2 = cb.x2 + 0.91;
    const netZ = (x: number) => 0.914 + (1.07 - 0.914) * Math.pow(Math.abs(x - XC) / ((nx2 - nx1) / 2), 2);
    const cols = 26;
    for (let i = 0; i <= cols; i++) {
      const x = nx1 + ((nx2 - nx1) * i) / cols;
      line({ x, y: NET_Y, z: 0 }, { x, y: NET_Y, z: netZ(x) }, 0.012, "rgba(15,15,15,.45)");
    }
    for (let j = 1; j <= 7; j++) {
      const fz = j / 7;
      for (let i = 0; i < cols; i++) {
        const x1 = nx1 + ((nx2 - nx1) * i) / cols;
        const x2 = nx1 + ((nx2 - nx1) * (i + 1)) / cols;
        line({ x: x1, y: NET_Y, z: netZ(x1) * fz }, { x: x2, y: NET_Y, z: netZ(x2) * fz }, 0.012, "rgba(15,15,15,.4)");
      }
    }
    for (let i = 0; i < cols; i++) {
      const x1 = nx1 + ((nx2 - nx1) * i) / cols;
      const x2 = nx1 + ((nx2 - nx1) * (i + 1)) / cols;
      line({ x: x1, y: NET_Y, z: netZ(x1) }, { x: x2, y: NET_Y, z: netZ(x2) }, 0.05, "#f5f5f0");
    }
    line({ x: nx1, y: NET_Y, z: 0 }, { x: nx1, y: NET_Y, z: 1.07 }, 0.09, "#444");
    line({ x: nx2, y: NET_Y, z: 0 }, { x: nx2, y: NET_Y, z: 1.07 }, 0.09, "#444");

    // joueurs
    const drawPlayer = (who: Who) => {
      const pos = playerAt(who, rally, court, point.s, tNow);
      const h = who === "me" ? 1.5 : 1.8;
      const shirt = who === "me" ? "#d9822b" : "#2f6fa8";
      const foot = { x: pos.x, y: pos.y, z: 0 };
      // ombre
      const sh: V3[] = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        sh.push({ x: pos.x + Math.cos(a) * 0.45, y: pos.y + Math.sin(a) * 0.3, z: 0.003 });
      }
      poly(sh, "rgba(0,0,0,.28)");
      const hip = { x: pos.x, y: pos.y, z: h * 0.5 };
      const sho = { x: pos.x, y: pos.y, z: h * 0.82 };
      const hd = { x: pos.x, y: pos.y, z: h * 0.93 };
      line({ x: foot.x - 0.13, y: foot.y, z: 0 }, hip, 0.1, "#222831");
      line({ x: foot.x + 0.13, y: foot.y, z: 0 }, hip, 0.1, "#222831");
      line(hip, sho, 0.26, shirt);
      const p0 = proj(hd);
      if (p0) {
        g.beginPath();
        g.arc(p0.x, p0.y, (F * 0.11) / p0.d, 0, Math.PI * 2);
        g.fillStyle = "#e8c4a0";
        g.fill();
      }
      // bras + raquette
      const c = rally.contacts.reduce((best, k) => (k.who === who && Math.abs(k.t - tNow) < Math.abs(best.t - tNow) ? k : best), { t: -99, who, x: 0, y: 0, z: 0 });
      const w = Math.max(0, 1 - Math.abs(tNow - c.t) / 0.28);
      const hand: V3 = { x: pos.x + 0.35, y: pos.y, z: h * 0.55 };
      const rest: V3 = { x: hand.x + 0.2, y: hand.y + (who === "me" ? -0.15 : 0.15), z: hand.z - 0.1 };
      const head: V3 = w > 0 ? { x: rest.x + (c.x - rest.x) * w, y: rest.y + (c.y - rest.y) * w, z: rest.z + (c.z - rest.z) * w } : rest;
      line(sho, hand, 0.08, shirt);
      line(hand, head, 0.03, "#222");
      const ph = proj(head);
      if (ph) {
        g.beginPath();
        g.ellipse(ph.x, ph.y, (F * 0.14) / ph.d, (F * 0.18) / ph.d, 0, 0, Math.PI * 2);
        g.lineWidth = Math.max(1, (F * 0.02) / ph.d);
        g.strokeStyle = "#111";
        g.stroke();
      }
    };
    // le joueur le plus loin d'abord
    const order: Who[] = (proj({ x: XC, y: 23.77, z: 1 })?.d ?? 0) > (proj({ x: XC, y: 0, z: 1 })?.d ?? 0) ? ["me", "opp"] : ["opp", "me"];
    order.forEach(drawPlayer);

    drawTrail(false);

    // balle + ombre
    const cur = S[idx];
    const ps = proj({ x: cur.x, y: cur.y, z: 0 });
    if (ps) {
      g.beginPath();
      g.ellipse(ps.x, ps.y, (F * 0.14) / ps.d, (F * 0.07) / ps.d, 0, 0, Math.PI * 2);
      g.fillStyle = `rgba(0,0,0,${Math.max(0.15, 0.5 - cur.z * 0.12)})`;
      g.fill();
    }
    const pbll = proj(cur);
    if (pbll) {
      const r = Math.max(2.5, (F * BALL_R * 2.4) / pbll.d);
      const gr = g.createRadialGradient(pbll.x - r * 0.3, pbll.y - r * 0.3, r * 0.1, pbll.x, pbll.y, r);
      gr.addColorStop(0, "#f2ff7a");
      gr.addColorStop(1, "#b5cf1c");
      g.beginPath();
      g.arc(pbll.x, pbll.y, r, 0, Math.PI * 2);
      g.fillStyle = gr;
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = "rgba(0,0,0,.5)";
      g.stroke();
    }
  }, [rally, tNow, camId, size, cb.x1, cb.x2, cb.y0, cb.y1, court, point.s]);

  if (!rally) return <p className="text-sm text-muted">Pas de trajectoire enregistrée pour ce point (service raté, ou match noté avant cette option).</p>;
  const idx = Math.min(rally.samples.length - 1, Math.floor(tNow * FPS));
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
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className="min-h-11 rounded-lg border-2 border-ink bg-ink px-4 text-sm font-medium text-white" onClick={() => { if (done) { tRef.current = 0; setTNow(0); } setPlaying(!playing || done); }}>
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
