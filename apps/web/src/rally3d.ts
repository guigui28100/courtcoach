// Trajectoire réaliste d'un échange (balle en vol, rebonds, frappes) à partir des rebonds touchés.
// Tout est calculé avec la pesanteur ; rien n'est envoyé sur Internet.
import { NET_Y, XC, courtBox, courtOf, other, serverSpot, sideOf, type Court, type Point, type Setup, type Who } from "./matchStats";

export const G = 9.81;
export const BALL_R = 0.033;
export const FPS = 120;

export type Sample = { t: number; x: number; y: number; z: number; ball: number; who: Who };
export type Contact = { t: number; who: Who; x: number; y: number; z: number; volley?: boolean; smash?: boolean };
export type Bounce = { t: number; x: number; y: number; out: boolean };
export type Rally = { samples: Sample[]; dur: number; contacts: Contact[]; bounces: Bounce[]; ends: "winner" | "out" | "net" };

type V = { x: number; y: number; z: number };
const dist2 = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y);

/** Vol balistique de A à B en T secondes (pesanteur seule). Retourne une fonction temps -> position. */
function ballistic(a: V, b: V, T: number) {
  const vz = (b.z - a.z + 0.5 * G * T * T) / T;
  return (t: number): V => {
    const s = t / T;
    return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + vz * t - 0.5 * G * t * t };
  };
}

/** Durée d'un vol de A à B : vitesse donnée, ralentie tant que la balle ne passe pas assez haut au-dessus du filet. */
export function flightTime(a: V, b: V, speed: number, clearance = 1.12) {
  const D = Math.max(0.5, dist2(a, b));
  let T = D / speed;
  const sn = (NET_Y - a.y) / (b.y - a.y || 1e-9);
  if (sn <= 0.02 || sn >= 0.98) return T;
  for (let k = 0; k < 25; k++) {
    const f = ballistic(a, b, T);
    if (f(sn * T).z >= clearance) break;
    T *= 1.1;
  }
  return Math.min(T, 3);
}

/** Distance (en mètres) entre le rebond et l'endroit où le joueur frappe : la même à chaque coup. */
export const HIT_DIST = 2.2;
/** Temps laissé après la dernière balle pour que les joueurs se replacent. */
const TAIL = 1;

export function build(setup: Setup, p: Point, deuce: boolean): Rally | null {
  if (!p.t || !p.t.length) return null;
  const court = courtOf(setup);
  const cb = courtBox(court);
  const server = p.s;
  // Une balle volleyée n'a pas de rebond : le point noté est l'endroit où l'autre joueur la frappe, à hauteur de volée.
  const vol = (i: number) => i >= 1 && !!p.v?.includes(i);
  const B: V[] = p.t.map(([x, y], i) => ({ x, y, z: vol(i) ? (Math.abs(y - NET_Y) < 4 ? 1.15 : 1.0) : BALL_R }));
  const samples: Sample[] = [];
  const contacts: Contact[] = [];
  const bounces: Bounce[] = [];
  let cursor = 0;
  const dt = 1 / FPS;

  const push = (f: (t: number) => V, T: number, ball: number, who: Who) => {
    const n = Math.max(2, Math.round(T * FPS));
    for (let i = 0; i < n; i++) {
      const t = (i / n) * T;
      const q = f(t);
      samples.push({ t: cursor + t, x: q.x, y: q.y, z: Math.max(BALL_R, q.z), ball, who });
    }
    cursor += T;
  };

  const spot = serverSpot(server, deuce, court);
  let C: V = { x: spot.x, y: spot.y, z: 2.6 };
  const n = B.length;
  const isFaultEnd = p.k === "ue" || p.k === "fe";

  // Après un rebond, la balle repart vers le fond ; le joueur la frappe à hauteur de coup.
  const postBounce = (from: V, dirFrom: V, receiver: Who, beyond: number, zc: number, fixed?: number, target?: { x: number; y: number }) => {
    const hx = from.x - dirFrom.x;
    const hy = from.y - dirFrom.y;
    const len = Math.hypot(hx, hy) || 1;
    const dir = { x: hx / len, y: hy / len };
    const baseY = sideOf(receiver) === "B" ? cb.y1 : cb.y0;
    const dy = Math.abs(baseY - from.y);
    const dc = fixed ?? Math.min(9, Math.max(1.8, (dy + beyond) / Math.max(Math.abs(dir.y), 0.3)));
    const vIn = len > 0 ? 18 : 12;
    const vh = Math.min(12, Math.max(6, 0.5 * vIn));
    let to: V = { x: Math.min(12.5, Math.max(-1.5, from.x + dir.x * dc)), y: from.y + dir.y * dc, z: zc };
    if (target) to = { x: target.x, y: target.y, z: zc };
    const T = target ? Math.max(0.35, dist2(from, to) / vh) : dc / vh;
    return { to, T, f: ballistic(from, to, T) };
  };

  for (let i = 0; i < n; i++) {
    const hitter: Who = i % 2 === 0 ? server : other(server);
    // smash : la dernière balle du point, jouée au-dessus de la tête et frappée fort
    const smash = p.shot === "sm" && i === n - 1 && i >= 1 && hitter === p.by && !isFaultEnd;
    if (smash) C = { ...C, z: 2.45 };
    contacts.push({ t: cursor, who: hitter, x: C.x, y: C.y, z: C.z, volley: vol(i - 1), smash });
    const speed = i === 0 ? 34 : smash ? 31 : Math.abs(C.y - NET_Y) < 5 ? 17 : 24;
    const T = flightTime(C, B[i], speed);
    push(ballistic(C, B[i], T), T, i, hitter);
    if (!vol(i)) bounces.push({ t: cursor, x: B[i].x, y: B[i].y, out: false });
    const receiver = other(hitter);
    if (i < n - 1 && vol(i)) {
      C = { ...B[i] }; // volée : l'autre joueur frappe tout de suite, sans rebond
    } else if (i < n - 1) {
      const zc = Math.abs(B[i].y - NET_Y) < 5 ? 1.2 : 0.9;
      // retour de service : le relanceur attend derrière la ligne de fond, près du couloir du côté où arrive le service
      const spot = i === 0 ? { x: B[0].x >= XC ? cb.x2 - 0.4 : cb.x1 + 0.4, y: sideOf(receiver) === "B" ? cb.y1 + 0.5 : cb.y0 - 0.5 } : undefined;
      const pb = postBounce(B[i], C, receiver, 1.4, zc, HIT_DIST, spot);
      push(pb.f, pb.T, i, hitter);
      C = pb.to;
    } else {
      // fin de l'échange
      const faulter: Who = n % 2 === 0 ? server : other(server);
      const isFault = p.k === "ue" || p.k === "fe";
      if (isFault && faulter === p.by) {
        if (vol(i)) C = { ...B[i] };
        else {
          const zc = Math.abs(B[i].y - NET_Y) < 5 ? 1.2 : 0.9;
          const pb = postBounce(B[i], C, receiver, 1.4, zc, HIT_DIST);
          push(pb.f, pb.T, i, hitter);
          C = pb.to;
        }
        const fSmash = p.shot === "sm";
        if (fSmash) C = { ...C, z: 2.45 };
        contacts.push({ t: cursor, who: faulter, x: C.x, y: C.y, z: C.z, volley: vol(i), smash: fSmash });
        if (p.fk === "out" && p.f) {
          const tgt: V = { x: p.f[0], y: p.f[1], z: BALL_R };
          const T2 = flightTime(C, tgt, 24);
          push(ballistic(C, tgt, T2), T2, n, faulter);
          bounces.push({ t: cursor, x: tgt.x, y: tgt.y, out: true });
          const pb2 = postBounce(tgt, C, other(faulter), 2.5, 0.6);
          push(pb2.f, pb2.T, n, faulter);
          return { samples, dur: cursor + dt + TAIL, contacts, bounces, ends: "out" };
        }
        // filet : la balle touche la bande et retombe de son côté
        const sideSign = sideOf(faulter) === "B" ? 1 : -1;
        const N: V = { x: C.x + (XC - C.x) * 0.2, y: NET_Y + sideSign * 0.03, z: 0.78 };
        const T2 = Math.max(0.25, dist2(C, N) / 20);
        push(ballistic(C, N, T2), T2, n, faulter);
        const fall = (t: number): V => ({ x: N.x, y: N.y + sideSign * 0.35 * (t / 0.3), z: N.z - 0.5 * G * t * t });
        const Tf = Math.sqrt((2 * (N.z - BALL_R)) / G);
        push(fall, Tf, n, faulter);
        return { samples, dur: cursor + dt + TAIL, contacts, bounces, ends: "net" };
      }
      if (vol(i)) {
        // volée gagnante : le volleyeur frappe (on le voit au filet), puis il retourne au fond pendant que la balle finit sa course
        if (p.k === "win" && p.by === receiver) {
          const Cv: V = { ...B[i] };
          contacts.push({ t: cursor, who: receiver, x: Cv.x, y: Cv.y, z: Cv.z, volley: true });
          const farY = sideOf(receiver) === "B" ? cb.y0 + 2.5 : cb.y1 - 2.5;
          const tgt: V = { x: XC + (XC - Cv.x) * 0.8, y: farY, z: BALL_R };
          const Tv = flightTime(Cv, tgt, 20);
          push(ballistic(Cv, tgt, Tv), Tv, n, receiver);
          bounces.push({ t: cursor, x: tgt.x, y: tgt.y, out: false });
          const pbv = postBounce(tgt, Cv, other(receiver), 3.5, 1.4);
          push(pbv.f, pbv.T, n, receiver);
        }
        return { samples, dur: cursor + dt + TAIL, contacts, bounces, ends: "winner" };
      }
      // coup gagnant ou ace : la balle poursuit sa route derrière le fond
      const pb = postBounce(B[i], C, receiver, 3.5, 1.4);
      push(pb.f, pb.T, i, hitter);
      return { samples, dur: cursor + dt + TAIL, contacts, bounces, ends: "winner" };
    }
  }
  return { samples, dur: cursor + dt + TAIL, contacts, bounces, ends: "winner" };
}

/** Position d'un joueur à l'instant t : après sa frappe il revient vers le milieu du fond de court (sauf après une volée : il reste au filet), puis rejoint son prochain point de frappe. */
export function playerAt(who: Who, rally: Rally, court: Court, server: Who, t: number): { x: number; y: number } {
  const cb = courtBox(court);
  const baseY = sideOf(who) === "B" ? cb.y1 + 0.8 : cb.y0 - 0.8;
  const mid = { x: XC, y: baseY }; // position d'attente : milieu, derrière la ligne de fond
  const ease = (u: number) => { const e = Math.min(1, Math.max(0, u)); return e * e * (3 - 2 * e); };
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  void server;
  const mine = rally.contacts.filter((c) => c.who === who);
  // le relanceur attend déjà à l'endroit de son retour (derrière la ligne de fond, près du couloir)
  const wait = who !== server && mine.length ? { x: mine[0].x, y: baseY } : mid;
  const keys = [{ t: -1, x: wait.x, y: wait.y, first: true, volley: false }, ...mine.map((c) => ({ t: c.t, x: c.x, y: c.y, first: false, volley: !!c.volley }))];
  if (t <= keys[0].t) return { x: keys[0].x, y: keys[0].y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const s = (t - a.t) / (b.t - a.t || 1);
      if (a.first) return lerp(a, b, ease((s - 0.35) / 0.65));
      // 1) retour vers le milieu juste après la frappe, 2) départ vers la prochaine frappe
      if (a.volley) return lerp(a, b, ease((t - a.t - 0.1) / Math.max(0.05, b.t - a.t - 0.1))); // après une volée : il reste au filet
      const gap = b.t - a.t;
      const back = Math.min(0.9, 0.55 * gap); // temps pour revenir vers le milieu (jamais plus de 0,9 s)
      const u = t - a.t;
      if (u < back) return lerp(a, mid, ease(u / back));
      return lerp(mid, b, ease((u - back - 0.04 * gap) / Math.max(0.05, gap - back - 0.04 * gap)));
    }
  }
  const last = keys[keys.length - 1];
  if (last.first || last.volley) return { x: last.x, y: last.y };
  return lerp(last, mid, ease((t - last.t) / 0.9));
}
