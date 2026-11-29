// Statistiques d'un match en direct : tout se calcule dans le navigateur.
// Aucun nom d'adversaire : seulement son classement.

export type Who = "me" | "opp";
export const other = (w: Who): Who => (w === "me" ? "opp" : "me");

export type Setup = {
  me: string; // prénom de l'enfant (facultatif)
  myRank: string;
  oppRank: string;
  bestOf: 1 | 3 | 5;
  setGames: 4 | 6;
  noAd: boolean;
  finalMtb: boolean; // super jeu décisif à 10 dans le set décisif
  first: Who; // qui sert en premier
  date: string;
  court?: CourtId; // taille du terrain (selon le niveau)
};

export type Kind = "ace" | "df" | "win" | "fe" | "ue";
export type Point = {
  w: Who; // qui gagne le point
  s: Who; // qui sert
  f1: boolean; // première balle de service dedans
  k: Kind; // ace, double faute, coup gagnant, faute provoquée, faute directe
  by: Who; // qui a joué le dernier coup (ou fait la faute)
  shot?: string; // type du dernier coup
  len: number; // nombre de balles dedans (service compris)
  z?: "T" | "C" | "W"; // direction du service rentré
  t?: [number, number][]; // endroit de chaque rebond (en mètres), service compris
  v?: number[]; // numéros des balles VOLLEYÉES (sans rebond) : le point noté est l'endroit où la volée est frappée
  f?: [number, number]; // endroit touché pour une faute dans l'échange
  fk?: "net" | "out"; // faute au filet ou dehors
};

export const SHOTS: { id: string; label: string }[] = [
  { id: "cd", label: "Coup droit" },
  { id: "rv", label: "Revers" },
  { id: "sv", label: "Service" },
  { id: "rt", label: "Retour" },
  { id: "vo", label: "Volée" },
  { id: "sm", label: "Smash" },
  { id: "lo", label: "Lob" },
  { id: "am", label: "Amorti" },
  { id: "pa", label: "Passing" },
];
/** La balle numéro k (0 = service) est-elle une volée ? Oui si la balle d'avant n'a pas rebondi. */
export const isVolleyBall = (p: { v?: number[] }, k: number) => k >= 2 && !!p.v?.includes(k - 1);
/** Le dernier coup du point (celui de `by`) est-il une volée ? */
export function lastShotIsVolley(p: Pick<Point, "t" | "v" | "k">): boolean {
  const n = p.t?.length ?? 0;
  if (!n || !p.v?.length) return false;
  const lastBall = p.k === "ue" || p.k === "fe" ? n : n - 1; // numéro de la dernière balle frappée
  return lastBall >= 1 && p.v.includes(lastBall - 1);
}
export const shotLabel = (id?: string) => SHOTS.find((s) => s.id === id)?.label ?? "Non précisé";

/* ───────── Géométrie du court (en mètres) ───────── */
export type CourtId = "orange" | "vert" | "normal";
export type Court = { id: CourtId; label: string; len: number; wid: number; serv: number };
// Repères indicatifs (longueur, largeur, distance filet - ligne de service)
export const COURTS: Record<CourtId, Court> = {
  orange: { id: "orange", label: "Orange · 18 m", len: 18, wid: 6.5, serv: 4.5 },
  vert: { id: "vert", label: "Vert · 21 m", len: 21, wid: 8.23, serv: 5.5 },
  normal: { id: "normal", label: "Terrain normal · 23,77 m", len: 23.77, wid: 8.23, serv: 6.4 },
};
export const courtOf = (s: { court?: CourtId }): Court => COURTS[s.court ?? "normal"];
export const NET_Y = 11.885;
export const X1 = 1.37;
export const X2 = 9.6;
export const XC = 5.485;
export const Y0 = 0;
export const Y1 = 23.77;
export const SERVICE_LEN = 6.4;
export const sideOfY = (y: number): "B" | "T" => (y > NET_Y ? "B" : "T"); // B = en bas (mon enfant)
export const courtBox = (c: Court = COURTS.normal) => ({ x1: XC - c.wid / 2, x2: XC + c.wid / 2, y0: NET_Y - c.len / 2, y1: NET_Y + c.len / 2 });
export const inSingles = (x: number, y: number, c: Court = COURTS.normal) => { const b = courtBox(c); return x >= b.x1 && x <= b.x2 && y >= b.y0 && y <= b.y1; };
export const sideOf = (w: Who): "B" | "T" => (w === "me" ? "B" : "T");

/** Boîte de service visée (rectangle) selon le serveur et le côté (pair = à droite du serveur). */
export function serviceBox(server: Who, deuce: boolean, c: Court = COURTS.normal) {
  const B = courtBox(c);
  const SL = c.serv;
  const targetTop = server === "me";
  const left = server === "me" ? deuce : !deuce; // la boîte visée est à gauche de l'écran ?
  return {
    x1: left ? B.x1 : XC,
    x2: left ? XC : B.x2,
    y1: targetTop ? NET_Y - SL : NET_Y,
    y2: targetTop ? NET_Y : NET_Y + SL,
  };
}
/** Position du serveur (pour dessiner le point de départ). */
export function serverSpot(server: Who, deuce: boolean, c: Court = COURTS.normal) {
  const B = courtBox(c);
  const right = server === "me" ? deuce : !deuce; // à droite de l'écran
  return { x: right ? XC + 1.7 : XC - 1.7, y: server === "me" ? B.y1 + 0.6 : B.y0 - 0.6 };
}
export function serveZone(server: Who, x: number, c: Court = COURTS.normal): "T" | "C" | "W" {
  const d = Math.abs(x - XC);
  const third = c.wid / 2 / 3;
  return d < third ? "T" : d < 2 * third ? "C" : "W";
}
export const ZONE_LABEL = { T: "Sur la T", C: "Au corps", W: "À l'extérieur" } as const;

/** Interprète un toucher de service. */
export function judgeServe(server: Who, deuce: boolean, x: number, y: number, c: Court = COURTS.normal) {
  const b = serviceBox(server, deuce, c);
  const ok = x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2;
  return ok ? { ok: true as const, z: serveZone(server, x, c) } : { ok: false as const };
}

/** Interprète un toucher d'échange. index = numéro de la balle dans l'échange (le service = 0).
 *  volley = la balle n'a pas rebondi : le toucher est l'endroit où l'autre joueur la frappe (n'importe où de son côté). */
export function judgeRally(server: Who, index: number, x: number, y: number, c: Court = COURTS.normal, volley = false) {
  const shooter = index % 2 === 0 ? server : other(server);
  const wanted = other(shooter); // la balle doit retomber chez l'autre
  const into = sideOf(wanted);
  if (volley) return sideOfY(y) === into ? { kind: "in" as const, shooter } : { kind: "same" as const, shooter };
  if (!inSingles(x, y, c)) return { kind: "out" as const, shooter };
  if (sideOfY(y) === into) return { kind: "in" as const, shooter };
  return { kind: "same" as const, shooter }; // même côté que la balle précédente : correction du repère
}

/* ───────── Score ───────── */
export type SetScore = { m: number; o: number; tb?: string; mtb?: boolean };
export type State = {
  sets: SetScore[];
  gm: number;
  go: number;
  pm: number;
  po: number;
  tb: boolean;
  mtb: boolean;
  gameFirst: Who;
  n: number; // points joués dans le jeu en cours
  done: boolean;
  winner?: Who;
  setsM: number;
  setsO: number;
};
export const needSets = (s: Setup) => Math.ceil(s.bestOf / 2);

export function initial(s: Setup): State {
  return { sets: [], gm: 0, go: 0, pm: 0, po: 0, tb: false, mtb: false, gameFirst: s.first, n: 0, done: false, setsM: 0, setsO: 0 };
}
export function serverOf(st: State): Who {
  if (!st.tb && !st.mtb) return st.gameFirst;
  const k = st.n;
  return k === 0 || Math.floor((k + 1) / 2) % 2 === 0 ? st.gameFirst : other(st.gameFirst);
}
export const isDeuceSide = (st: State) => st.n % 2 === 0;

export type Ctx = {
  s: Who;
  set: number;
  gm: number;
  go: number;
  pm: number;
  po: number;
  tb: boolean;
  mtb: boolean;
  deuce: boolean;
  bp: Who | null; // qui a une balle de break
  crit: boolean; // point important
  game: number; // numéro du jeu dans le match
};

function ctxOf(setup: Setup, st: State, game: number): Ctx {
  const s = serverOf(st);
  const r = other(s);
  const ps = s === "me" ? st.pm : st.po;
  const pr = r === "me" ? st.pm : st.po;
  let bp: Who | null = null;
  let crit = false;
  if (!st.tb && !st.mtb) {
    if (pr >= 3 && (setup.noAd || pr > ps)) bp = r;
    if (ps >= 3 && pr >= 3) crit = true;
  } else if (st.pm >= 5 && st.po >= 5) crit = true;
  if (bp) crit = true;
  return { s, set: st.sets.length, gm: st.gm, go: st.go, pm: st.pm, po: st.po, tb: st.tb, mtb: st.mtb, deuce: isDeuceSide(st), bp, crit, game };
}

export function step(setup: Setup, st: State, w: Who): State {
  const x: State = { ...st, sets: st.sets.slice() };
  if (w === "me") x.pm++;
  else x.po++;
  x.n++;
  const target = x.mtb ? 10 : x.tb ? 7 : setup.noAd ? 4 : 4;
  const diff = Math.abs(x.pm - x.po);
  const mx = Math.max(x.pm, x.po);
  const gameOver = x.tb || x.mtb ? mx >= target && diff >= 2 : setup.noAd ? mx >= 4 : mx >= 4 && diff >= 2;
  if (!gameOver) return x;
  const gw: Who = x.pm > x.po ? "me" : "opp";
  const finishedFirst = x.gameFirst;
  let setDone = false;
  if (x.mtb) {
    x.sets.push({ m: gw === "me" ? 1 : 0, o: gw === "opp" ? 1 : 0, tb: `${x.pm}-${x.po}`, mtb: true });
    setDone = true;
  } else if (x.tb) {
    const g = setup.setGames;
    x.sets.push({ m: gw === "me" ? g + 1 : g, o: gw === "opp" ? g + 1 : g, tb: `${Math.min(x.pm, x.po)}` });
    setDone = true;
  } else {
    if (gw === "me") x.gm++;
    else x.go++;
    const g = setup.setGames;
    const lead = Math.abs(x.gm - x.go);
    if (Math.max(x.gm, x.go) >= g && lead >= 2) {
      x.sets.push({ m: x.gm, o: x.go });
      setDone = true;
    } else if (x.gm === g && x.go === g) {
      x.tb = true;
    }
  }
  x.pm = 0;
  x.po = 0;
  x.n = 0;
  x.gameFirst = other(finishedFirst);
  if (setDone) {
    const last = x.sets[x.sets.length - 1];
    if (last.m > last.o) x.setsM++;
    else x.setsO++;
    x.gm = 0;
    x.go = 0;
    x.tb = false;
    const need = needSets(setup);
    if (x.setsM >= need || x.setsO >= need) {
      x.done = true;
      x.winner = x.setsM > x.setsO ? "me" : "opp";
    } else if (setup.bestOf > 1 && setup.finalMtb && x.setsM === need - 1 && x.setsO === need - 1) {
      x.mtb = true;
    }
  }
  return x;
}

export function replay(setup: Setup, pts: Point[]) {
  let st = initial(setup);
  const ctx: Ctx[] = [];
  let game = 0;
  for (const p of pts) {
    const before = st.n;
    ctx.push(ctxOf(setup, st, game));
    st = step(setup, st, p.w);
    if (st.n === 0 && before >= 0) game++;
  }
  return { ctx, st };
}

const PT = ["0", "15", "30", "40"];
export function pointsText(setup: Setup, st: State) {
  if (st.tb || st.mtb) return [String(st.pm), String(st.po)] as const;
  if (st.pm >= 3 && st.po >= 3 && !setup.noAd) {
    if (st.pm === st.po) return ["40", "40"] as const;
    return st.pm > st.po ? (["Av", "40"] as const) : (["40", "Av"] as const);
  }
  return [PT[Math.min(st.pm, 3)], PT[Math.min(st.po, 3)]] as const;
}
export function setsText(st: State) {
  return st.sets.map((s) => (s.mtb ? `${s.m > s.o ? "1-0" : "0-1"} (${s.tb})` : `${s.m}-${s.o}${s.tb !== undefined ? `(${s.tb})` : ""}`)).join("  ");
}

/** Change la façon dont un point s'est terminé : coup gagnant, faute provoquée ou faute directe (le gagnant du point ne change pas). */
export function setEnding(p: Point, k: "win" | "ue" | "fe"): Point {
  if (p.k === "ace" || p.k === "df") return p;
  if (k === "win") return { ...p, k: "win", by: p.w, f: undefined, fk: undefined };
  return { ...p, k, by: other(p.w) };
}
export const endsWithWinner = (p: Point) => p.k === "win" || p.k === "ace";

/* ───────── Zones du terrain ───────── */
export type ZCell = { n: number; won: number };
export type ZGrid = ZCell[]; // 9 cases : profondeur (0 filet, 1 milieu, 2 fond) x 3 + colonne (0 gauche, 1 centre, 2 droite, vue de l'écran)
export const emptyGrid = (): ZGrid => Array.from({ length: 9 }, () => ({ n: 0, won: 0 }));
export const DEPTH_LABEL = ["Près du filet", "Milieu du court", "Fond du court"];
export function zoneOf(x: number, y: number, c: Court) {
  const dist = Math.abs(y - NET_Y);
  const half = c.len / 2;
  const depth = dist < c.serv ? 0 : dist > half - half * 0.23 ? 2 : 1;
  const rel = (x - XC) / (c.wid / 2);
  const lane = rel < -1 / 3 ? 0 : rel > 1 / 3 ? 2 : 1;
  return { side: sideOfY(y), depth, lane, idx: depth * 3 + lane };
}
export type Zones = { rally: ZGrid; ret: ZGrid; serve: ZGrid };
export type Errs = { net: number; long: number; wide: number };

/* ───────── Statistiques ───────── */
export type PS = {
  won: number;
  winners: number; // coups gagnants (aces compris)
  aces: number;
  df: number;
  ue: number; // fautes directes
  fe: number; // fautes provoquées commises
  serveN: number;
  first: number; // premières balles dedans
  firstWon: number;
  secondN: number;
  secondWon: number;
  secondIn: number;
  retN: number;
  retWon: number;
  ret1N: number;
  ret1Won: number;
  ret2N: number;
  ret2Won: number;
  bpFaced: number;
  bpSaved: number;
  bpChances: number;
  bpConv: number;
  critN: number;
  critWon: number;
  zones: Record<"T" | "C" | "W", { n: number; won: number }>;
  deuce: { n: number; won: number };
  ad: { n: number; won: number };
  shots: Record<string, { w: number; e: number }>;
};
export type Stats = {
  total: number;
  me: PS;
  opp: PS;
  avgLen: number;
  longest: number;
  buckets: { id: string; label: string; n: number; meWon: number }[];
  momentum: number[];
  streak: { me: number; opp: number };
  bySet: { me: number; opp: number }[];
  games: { me: number; opp: number };
  zones: { me: Zones; opp: Zones };
  errs: { me: Errs; opp: Errs };
};

const blank = (): PS => ({
  won: 0, winners: 0, aces: 0, df: 0, ue: 0, fe: 0, serveN: 0, first: 0, firstWon: 0, secondN: 0, secondWon: 0, secondIn: 0,
  retN: 0, retWon: 0, ret1N: 0, ret1Won: 0, ret2N: 0, ret2Won: 0, bpFaced: 0, bpSaved: 0, bpChances: 0, bpConv: 0, critN: 0, critWon: 0,
  zones: { T: { n: 0, won: 0 }, C: { n: 0, won: 0 }, W: { n: 0, won: 0 } }, deuce: { n: 0, won: 0 }, ad: { n: 0, won: 0 }, shots: {},
});

export function computeStats(setup: Setup, pts: Point[]): Stats {
  const { ctx, st } = replay(setup, pts);
  const court = courtOf(setup);
  const zones = { me: { rally: emptyGrid(), ret: emptyGrid(), serve: emptyGrid() }, opp: { rally: emptyGrid(), ret: emptyGrid(), serve: emptyGrid() } };
  const errs = { me: { net: 0, long: 0, wide: 0 }, opp: { net: 0, long: 0, wide: 0 } };
  const S = { me: blank(), opp: blank() };
  const buckets = [
    { id: "c", label: "Courts (1 à 3 balles)", n: 0, meWon: 0 },
    { id: "m", label: "Moyens (4 à 7 balles)", n: 0, meWon: 0 },
    { id: "l", label: "Longs (8 balles ou plus)", n: 0, meWon: 0 },
  ];
  const momentum: number[] = [];
  const bySet: { me: number; opp: number }[] = [];
  let diff = 0;
  let cur = { me: 0, opp: 0 };
  let sum = 0;
  let longest = 0;
  const streak = { me: 0, opp: 0 };
  let run: { w: Who; n: number } | null = null;
  const addShot = (p: PS, id: string | undefined, good: boolean) => {
    const k = id ?? "?";
    p.shots[k] = p.shots[k] ?? { w: 0, e: 0 };
    if (good) p.shots[k].w++;
    else p.shots[k].e++;
  };
  pts.forEach((p, i) => {
    const c = ctx[i];
    const w = S[p.w];
    const sv = S[p.s];
    const rv = S[other(p.s)];
    const lose = other(p.w);
    w.won++;
    sv.serveN++;
    rv.retN++;
    if (p.w === other(p.s)) rv.retWon++;
    if (p.f1) {
      sv.first++;
      rv.ret1N++;
      if (p.w === p.s) sv.firstWon++;
      else rv.ret1Won++;
    } else {
      sv.secondN++;
      rv.ret2N++;
      if (p.k !== "df") sv.secondIn++;
      if (p.w === p.s) sv.secondWon++;
      else rv.ret2Won++;
    }
    if (p.k === "ace") {
      sv.aces++;
      sv.winners++;
    } else if (p.k === "df") sv.df++;
    else if (p.k === "win") {
      S[p.by].winners++;
      addShot(S[p.by], p.shot, true);
    } else if (p.k === "ue") {
      S[p.by].ue++;
      addShot(S[p.by], p.shot, false);
    } else if (p.k === "fe") {
      S[p.by].fe++;
      addShot(S[p.by], p.shot, false);
    }
    if (p.z) {
      sv.zones[p.z].n++;
      if (p.w === p.s) sv.zones[p.z].won++;
    }
    const sd = c.deuce ? sv.deuce : sv.ad;
    sd.n++;
    if (p.w === p.s) sd.won++;
    if (c.bp) {
      const bpW = c.bp;
      S[bpW].bpChances++;
      S[other(bpW)].bpFaced++;
      if (p.w === bpW) S[bpW].bpConv++;
      else S[other(bpW)].bpSaved++;
    }
    if (c.crit) {
      S.me.critN++;
      S.opp.critN++;
      S[p.w].critWon++;
    }
    if (p.t) {
      p.t.forEach(([x, y], k) => {
        const hitter: Who = k % 2 === 0 ? p.s : other(p.s);
        if (p.v?.includes(k)) return; // volée : pas de rebond, donc rien à ranger dans les zones
        const z = zoneOf(x, y, court);
        if (k === 0) {
          // service : profondeur dans la boîte de service, colonne = direction (T, corps, extérieur)
          const dist = Math.abs(y - NET_Y);
          const d = dist < court.serv / 3 ? 0 : dist < (2 * court.serv) / 3 ? 1 : 2;
          const l = serveZone(p.s, x, court);
          const cell = zones[hitter].serve[d * 3 + (l === "T" ? 0 : l === "C" ? 1 : 2)];
          cell.n++;
          if (p.w === hitter) cell.won++;
          return;
        }
        const cell = zones[hitter][k === 1 ? "ret" : "rally"][z.idx];
        cell.n++;
        if (p.w === hitter) cell.won++;
      });
    }
    if (p.k === "ue" || p.k === "fe") {
      const e = errs[p.by];
      if (p.fk === "net" || (!p.f && p.fk !== "out")) e.net++;
      else if (p.f) {
        const bx = courtBox(court);
        if (p.f[0] < bx.x1 || p.f[0] > bx.x2) e.wide++;
        else e.long++;
      }
    }
    const b = p.len <= 3 ? buckets[0] : p.len <= 7 ? buckets[1] : buckets[2];
    b.n++;
    if (p.w === "me") b.meWon++;
    sum += p.len;
    longest = Math.max(longest, p.len);
    diff += p.w === "me" ? 1 : -1;
    momentum.push(diff);
    // séries et sets
    if (run && run.w === p.w) run.n++;
    else run = { w: p.w, n: 1 };
    streak[p.w] = Math.max(streak[p.w], run.n);
    cur[p.w]++;
    const next = ctx[i + 1];
    if (!next || next.set !== c.set) {
      bySet.push(cur);
      cur = { me: 0, opp: 0 };
    }
    void lose;
  });
  const games = { me: st.sets.reduce((a, s) => a + (s.mtb ? 0 : s.m), st.gm), opp: st.sets.reduce((a, s) => a + (s.mtb ? 0 : s.o), st.go) };
  return { total: pts.length, me: S.me, opp: S.opp, avgLen: pts.length ? sum / pts.length : 0, longest, buckets, momentum, streak, bySet, games, zones, errs };
}

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
export const pctText = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

/** Lecture du match en phrases simples (règles écrites à l'avance, pas d'intelligence artificielle). */
export function readOut(setup: Setup, s: Stats): string[] {
  const out: string[] = [];
  const nm = setup.me.trim() || "Ton enfant";
  if (s.total < 8) return ["Pas encore assez de points pour tirer des conclusions : continue à noter le match."];
  const m = s.me;
  const o = s.opp;
  const f1 = pct(m.first, m.serveN);
  if (f1 !== null) out.push(f1 >= 60 ? `Au service, ${nm} met ${f1} % de premières balles : c'est solide.` : `Seulement ${f1} % de premières balles pour ${nm} : le service est un axe de travail (viser 60 % ou plus).`);
  const w1 = pct(m.firstWon, m.first);
  const w2 = pct(m.secondWon, m.secondN);
  if (w1 !== null && w2 !== null) out.push(w2 < 45 ? `Sur seconde balle, ${nm} ne gagne que ${w2} % des points (${w1} % sur première) : la seconde est attaquée par l'adversaire.` : `${nm} gagne ${w1} % des points sur première balle et ${w2} % sur seconde : service fiable.`);
  if (m.df >= 3) out.push(`${m.df} doubles fautes : à surveiller, surtout sous pression.`);
  if (m.ue > m.winners && m.ue >= 5) out.push(`${m.ue} fautes directes pour ${m.winners} coups gagnants : jouer avec un peu plus de marge rendrait le jeu plus régulier.`);
  else if (m.winners > m.ue && m.winners >= 5) out.push(`Plus de coups gagnants (${m.winners}) que de fautes directes (${m.ue}) : jeu offensif bien maîtrisé.`);
  const retP = pct(m.retWon, m.retN);
  if (retP !== null) out.push(retP >= 40 ? `Au retour, ${nm} gagne ${retP} % des points : l'adversaire est mis en difficulté.` : `Au retour, ${nm} ne gagne que ${retP} % des points : travailler la mise en jeu du retour (profondeur, régularité).`);
  if (m.bpFaced >= 2) out.push(`Balles de break à défendre : ${m.bpSaved} sauvées sur ${m.bpFaced}.`);
  if (m.bpChances >= 2) out.push(`Balles de break à jouer : ${m.bpConv} converties sur ${m.bpChances}.`);
  const crit = pct(m.critWon, m.critN);
  if (crit !== null && m.critN >= 5) out.push(crit >= 50 ? `Sur les points importants, ${nm} gagne ${crit} % : bon sang-froid.` : `Sur les points importants, ${nm} ne gagne que ${crit} % : travailler la gestion de la pression.`);
  const [c, md, l] = s.buckets;
  if (c.n >= 5 && l.n >= 3) {
    const pc = pct(c.meWon, c.n) ?? 0;
    const pl = pct(l.meWon, l.n) ?? 0;
    if (pl + 15 < pc) out.push(`${nm} gagne ${pc} % des points courts mais ${pl} % des longs échanges : la patience et le physique sont à travailler.`);
    else if (pc + 15 < pl) out.push(`${nm} est meilleur dans les longs échanges (${pl} %) que dans les points courts (${pc} %) : chercher à prendre l'initiative plus tôt.`);
  }
  void md;
  const shots = Object.entries(m.shots).filter(([k, v]) => k !== "?" && v.e >= 3).sort((a, b) => b[1].e - a[1].e);
  if (shots.length) out.push(`Le coup qui coûte le plus de fautes : ${shotLabel(shots[0][0]).toLowerCase()} (${shots[0][1].e} fautes).`);
  if (s.streak.opp >= 5) out.push(`L'adversaire a pris ${s.streak.opp} points de suite à un moment : regarder ce qui s'est passé à cet instant.`);
  if (o.aces >= 3) out.push(`L'adversaire a servi ${o.aces} aces : la remise en jeu est à améliorer.`);
  return out;
}

/* ───────── Pour les tests et l'interface ───────── */
export const defaultSetup = (): Setup => ({
  me: "", myRank: "", oppRank: "", bestOf: 3, setGames: 6, noAd: false, finalMtb: true, first: "me", court: "normal", date: new Date().toISOString().slice(0, 10),
});
