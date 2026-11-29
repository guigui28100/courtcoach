// Commentaires « comme à la télé » d'un point rejoué : deux commentateurs, des phrases écrites à l'avance
// (règles simples, pas d'intelligence artificielle, rien n'est envoyé sur Internet).
import { NET_Y, type Point, type Setup, type Who, other } from "./matchStats";
import { balls, schemasOf, type BallInfo } from "./tactics";
import type { Rally } from "./rally3d";

export const COMMENTATORS = [
  { name: "Jean-Mi", role: "commentateur", color: "#1d4ed8" },
  { name: "Marc", role: "consultant", color: "#b45309" },
] as const;

export type Line = { t: number; voice: 0 | 1; text: string };

const pick = <T,>(list: T[], seed: number): T => list[Math.abs(seed) % list.length];

const SCHEMA_TEXT: Record<string, string[]> = {
  appr_direct: ["Il monte tout de suite au filet : c'est la montée directe !", "Montée directe, il ne laisse pas respirer son adversaire."],
  appr_short: ["Balle courte : il attaque et monte, l'approche classique.", "Il s'empare de la balle courte et file au filet."],
  appr_late: ["Une montée à contre-temps ! L'adversaire ne s'y attendait pas.", "Il monte alors que l'échange se jouait au fond : quel culot !"],
  passing: ["Et le passing-shot !", "Le passing ne laisse aucune chance au joueur du filet."],
  smash: ["Un smash puissant, point final.", "Smash ! La balle ne reviendra pas."],
  lob: ["Le lob sauve la situation.", "Joli lob par-dessus l'adversaire monté."],
  drop: ["Quel amorti, il a tout juste effleuré la balle !", "L'amorti : l'adversaire était loin derrière."],
  behind: ["Contre-pied parfait, il est parti du mauvais côté.", "Il part dans un sens, la balle va dans l'autre : le contre-pied."],
  fix: ["Il fixe son adversaire d'un côté, puis le déborde de l'autre.", "Fixation, puis débordement : très bien construit."],
  progr: ["Le débordement progressif : à chaque balle, l'adversaire est un peu plus loin.", "Il l'écarte de plus en plus : le débordement progressif."],
};

/** Les phrases du point, placées au bon moment du rejeu. */
export function commentary(setup: Setup, p: Point, deuce: boolean, rally: Rally, names: { me: string; opp: string }): Line[] {
  const b: BallInfo[] | null = balls(setup, p, deuce);
  if (!b || !b.length) return [];
  const nm = (w: Who) => (w === "me" ? (names.me.trim() && names.me !== "Mon enfant" ? names.me : "l'enfant") : "l'adversaire");
  const Nm = (w: Who) => { const s = nm(w); return s[0].toUpperCase() + s.slice(1); };
  const seed = p.len * 7 + (p.t?.length ?? 0) * 3 + (p.w === "me" ? 1 : 0) + Math.round((p.t?.[0]?.[0] ?? 0) * 10);
  const out: Line[] = [];
  const add = (t: number, voice: 0 | 1, text: string) => out.push({ t: Math.max(0, t), voice, text });
  const ct = (i: number) => rally.contacts[i]?.t ?? 0;
  const server = p.s;

  // 1. Le service
  add(0, 0, `${Nm(server)} au service, ${p.f1 ? "première" : "seconde"} balle.`);
  const serveWord = b[0].label.replace(/^Service /, "").toLowerCase();
  add(ct(0) + 0.35, 1, pick([`Service ${serveWord}.`, `Il place sa balle ${serveWord}.`], seed));

  // 2. L'échange : on ne commente que ce qui mérite une phrase
  let spoken = 0;
  for (const x of b) {
    if (x.i === 0) continue;
    const who = nm(x.hitter);
    const t = ct(x.i);
    if (x.i === 1) {
      const deep = x.depth === 2 ? "bien profond" : x.depth === 0 ? "court" : "à mi-court";
      add(t, 0, pick([`Retour ${x.volley ? "de volée " : ""}${x.dir === "cross" ? "croisé" : x.dir === "line" ? "le long de la ligne" : "au centre"}, ${deep}.`, `${Nm(x.hitter)} remet la balle, ${deep}.`], seed));
      spoken++;
    } else if (x.volley) {
      add(t, 1, pick([`Volée de ${who} !`, `${Nm(x.hitter)} prend la balle de volée.`], seed + x.i));
      spoken++;
    } else if (x.depth === 0 && x.i >= 2) {
      add(t, 0, pick([`Balle courte de ${who}.`, `${Nm(x.hitter)} raccourcit l'échange.`], seed + x.i));
      spoken++;
    } else if (x.i >= 2 && x.dir === "line" && b[x.i - 1]?.dir === "cross") {
      add(t, 1, pick([`${Nm(x.hitter)} change de direction, long de ligne.`, `Changement de direction de ${who}.`], seed + x.i));
      spoken++;
    } else if (x.i === 5 || x.i === 9 || x.i === 14) {
      add(t, 0, `Déjà ${x.i + 1} frappes dans cet échange, ${x.i >= 9 ? "quel combat !" : "ça dure."}`);
      spoken++;
    }
  }
  void spoken;

  // 3. La fin du point
  const lastT = rally.samples.length ? rally.samples[rally.samples.length - 1].t : rally.dur;
  const by = p.by;
  if (p.k === "ace") add(lastT - 0.3, 0, `${Nm(p.w)} ! Ace ! L'adversaire n'a rien vu venir.`);
  else if (p.k === "win") add(lastT - 0.3, 0, pick([`Coup gagnant de ${nm(by)} !`, `Point superbe de ${nm(by)} !`], seed));
  else if (p.k === "ue") {
    const how = rally.ends === "net" ? "dans le filet" : "dehors";
    add(lastT - 0.2, 0, pick([`Faute directe de ${nm(by)}, la balle finit ${how}.`, `${Nm(by)} manque son coup : ${how}.`], seed));
  } else if (p.k === "fe") add(lastT - 0.2, 0, `Faute provoquée : ${nm(by)} était sous pression.`);

  // 4. Le schéma tactique, en une phrase du consultant
  const sch = schemasOf(setup, p, deuce, b);
  const first = sch.find((s) => SCHEMA_TEXT[s.id]);
  if (first) add(lastT + 0.2, 1, pick(SCHEMA_TEXT[first.id], seed));
  else if (b.length >= 8) add(lastT + 0.2, 1, "Un long échange de fond de court : de la patience des deux côtés.");
  else if (b.some((x) => Math.abs(x.cy - NET_Y) < 4.5)) add(lastT + 0.2, 1, "Le jeu au filet a fait la différence.");
  void other;

  // pas de phrases qui se chevauchent : au moins 0,9 s entre deux phrases
  out.sort((a, c) => a.t - c.t);
  const spaced: Line[] = [];
  for (const l of out) {
    const prev = spaced[spaced.length - 1];
    if (prev && l.t - prev.t < 0.9) { l.t = prev.t + 0.9; }
    spaced.push(l);
  }
  const end = rally.dur;
  return spaced.filter((l) => l.t <= end - 0.05);
}
