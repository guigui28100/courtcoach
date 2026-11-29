// Schémas tactiques d'un point et d'un match, déduits de la position des rebonds (règles écrites à l'avance, pas d'IA).
import { XC, NET_Y, courtOf, other, replay, serveZone, type Point, type Setup, type Who, ZONE_LABEL } from "./matchStats";
import { build } from "./rally3d";

export type Dir = "cross" | "line" | "centre";
export type BallInfo = { volley: boolean; i: number; hitter: Who; dir: Dir; depth: 0 | 1 | 2; lane: 0 | 1 | 2; label: string; cx: number; cy: number; bx: number; by: number };
const DIR_LABEL: Record<Dir, string> = { cross: "croisé", line: "long de ligne", centre: "au centre" };
const DEPTH_WORD = ["court", "à mi-court", "profond"];

export function balls(setup: Setup, p: Point, deuce: boolean): BallInfo[] | null {
  if (!p.t || !p.t.length) return null;
  const r = build(setup, p, deuce);
  if (!r) return null;
  const court = courtOf(setup);
  const out: BallInfo[] = [];
  p.t.forEach(([bx, by], i) => {
    const hitter: Who = i % 2 === 0 ? p.s : other(p.s);
    const c = r.contacts[i];
    if (!c) return;
    const volley = !!p.v?.includes(i); // balle sans rebond : (bx, by) = endroit où elle est volleyée
    const dist = Math.abs(by - NET_Y);
    const depth = volley ? 1 : dist < court.serv ? 0 : dist > court.len / 2 - (court.len / 2) * 0.23 ? 2 : 1;
    const rc = c.x - XC;
    const rb = bx - XC;
    const lane = rb < -(court.wid / 6) ? 0 : rb > court.wid / 6 ? 2 : 1;
    let dir: Dir = "centre";
    if (Math.abs(rb) > 1.3) dir = rc * rb < 0 ? "cross" : Math.abs(rc) > 1.2 ? "line" : "centre";
    let label: string;
    if (volley) label = `${i === 1 ? "Retour" : "Balle"} ${DIR_LABEL[dir]}, repris de volée`;
    else if (i === 0) label = `Service ${ZONE_LABEL[serveZone(p.s, bx, court)].toLowerCase()}`;
    else label = `${i === 1 ? "Retour" : "Balle"} ${DIR_LABEL[dir]}, ${DEPTH_WORD[depth]}`;
    out.push({ volley, i, hitter, dir, depth: depth as 0 | 1 | 2, lane: lane as 0 | 1 | 2, label, cx: c.x, cy: c.y, bx, by });
  });
  return out;
}

/** Phrase simple qui résume le point. */
export function pointStory(b: BallInfo[], p: Point, nm: string): string {
  if (!b.length) return "";
  const nameOf = (w: Who) => (w === "me" ? nm : "L'adversaire");
  const parts: string[] = [b[0].label];
  if (b.length > 1) {
    const rest = b.slice(1);
    const crosses = rest.filter((x) => x.dir === "cross").length;
    const lines = rest.filter((x) => x.dir === "line");
    if (rest.length >= 3 && crosses >= rest.length - 1) parts.push("échange croisé");
    if (lines.length) parts.push(`${lines.length > 1 ? "plusieurs changements" : "un changement"} de direction long de ligne (${lines.map((x) => nameOf(x.hitter)).filter((v, i, a) => a.indexOf(v) === i).join(" et ")})`);
    if (rest.some((x) => x.depth === 0 && !x.volley)) parts.push("balle courte");
    if (b.some((x, j) => j > 0 && b[j - 1].volley)) parts.push("volée");
    if (rest.some((x) => Math.abs(x.cy - NET_Y) < 4.5)) parts.push("montée au filet");
    if (b.length >= 8) parts.push("long échange de fond de court");
  }
  return parts.join(" · ");
}

export type Pattern = { id: string; label: string; help: string; me: { n: number; won: number }; opp: { n: number; won: number } };
const DEFS: { id: string; label: string; help: string }[] = [
  { id: "serve1", label: "Service + 1", help: "Le serveur joue la 3e balle (il attaque après son service)." },
  { id: "cross3", label: "Échange croisé", help: "Au moins 3 balles croisées jouées dans le point." },
  { id: "line", label: "Long de ligne", help: "Au moins une balle jouée le long de la ligne." },
  { id: "change", label: "Changement de direction", help: "Une balle croisée suivie d'une balle long de ligne." },
  { id: "behind", label: "Contre-pied", help: "Balle envoyée du côté opposé à l'endroit où l'adversaire vient de frapper." },
  { id: "short", label: "Balle courte", help: "Balle qui retombe près du filet (amorti, slice court)." },
  { id: "volley", label: "Volée", help: "Le joueur frappe au moins une balle avant le rebond (volée)." },
  { id: "net", label: "Montée au filet", help: "Le joueur frappe une balle près du filet." },
  { id: "deep3", label: "Pression en fond de court", help: "Au moins 3 balles profondes jouées dans le point." },
  { id: "retdeep", label: "Retour profond", help: "Le retour retombe dans le dernier quart du court." },
];

export function patterns(setup: Setup, pts: Point[]): Pattern[] {
  const { ctx } = replay(setup, pts);
  const rows: Pattern[] = DEFS.map((d) => ({ ...d, me: { n: 0, won: 0 }, opp: { n: 0, won: 0 } }));
  const byId = (id: string) => rows.find((r) => r.id === id)!;
  pts.forEach((p, k) => {
    const b = balls(setup, p, ctx[k].deuce);
    if (!b) return;
    for (const P of ["me", "opp"] as Who[]) {
      const mine = b.filter((x) => x.hitter === P);
      const rally = mine.filter((x) => x.i >= 1);
      const used: Record<string, boolean> = {
        serve1: p.s === P && b.length >= 3,
        cross3: rally.filter((x) => x.dir === "cross").length >= 3,
        line: rally.some((x) => x.dir === "line"),
        change: rally.some((x, j) => x.dir === "line" && j > 0 && rally[j - 1].dir === "cross"),
        behind: rally.some((x) => {
          const prev = b.find((y) => y.i === x.i - 1);
          if (!prev) return false;
          const rc = prev.cx - XC; // où se trouve l'adversaire (sa dernière frappe)
          const rb = x.bx - XC;
          // l'adversaire a frappé depuis (prev.cx) : on joue de l'autre côté
          return Math.abs(rc) > 1.5 && Math.abs(rb) > 2 && rc * rb < 0;
        }),
        short: rally.some((x) => x.depth === 0 && !x.volley),
        volley: mine.some((x) => x.i >= 2 && !!p.v?.includes(x.i - 1)),
        net: mine.some((x) => x.i >= 1 && Math.abs(x.cy - NET_Y) < 4.5),
        deep3: rally.filter((x) => x.depth === 2).length >= 3,
        retdeep: mine.some((x) => x.i === 1 && x.depth === 2),
      };
      for (const id of Object.keys(used)) {
        if (!used[id]) continue;
        const cell = byId(id)[P];
        cell.n++;
        if (p.w === P) cell.won++;
      }
    }
  });
  return rows;
}

export function tacticReading(rows: Pattern[], nm: string): string[] {
  const out: string[] = [];
  const mine = rows.filter((r) => r.me.n >= 4).map((r) => ({ r, w: r.me.won / r.me.n }));
  if (mine.length) {
    const best = mine.slice().sort((a, b) => b.w - a.w)[0];
    const worst = mine.slice().sort((a, b) => a.w - b.w)[0];
    if (best.w >= 0.55) out.push(`Le schéma le plus payant de ${nm} : « ${best.r.label} » (${best.r.me.won} points gagnés sur ${best.r.me.n}).`);
    if (worst.w <= 0.4 && worst.r.id !== best.r.id) out.push(`Le schéma qui réussit le moins : « ${worst.r.label} » (${worst.r.me.won} sur ${worst.r.me.n}) : à travailler ou à éviter.`);
  }
  const theirs = rows.filter((r) => r.opp.n >= 4).map((r) => ({ r, w: r.opp.won / r.opp.n })).sort((a, b) => b.w - a.w)[0];
  if (theirs && theirs.w >= 0.6) out.push(`L'adversaire gagne surtout avec « ${theirs.r.label} » (${theirs.r.opp.won} sur ${theirs.r.opp.n}) : prévoir une réponse.`);
  if (!out.length) out.push("Pas encore assez d'échanges avec trajectoire pour dégager des schémas (il faut une dizaine de points).");
  return out;
}
