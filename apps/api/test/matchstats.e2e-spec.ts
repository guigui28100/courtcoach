import { build, flightTime, HIT_DIST, playerAt } from "../../web/src/rally3d";
import { commentary, COMMENTATORS } from "../../web/src/commentary";
import { balls, patterns, schemasOf } from "../../web/src/tactics";
import { describe, it, expect } from "vitest";
import { courtOf, defaultSetup, replay, step, initial, serverOf, judgeServe, judgeRally, COURTS, zoneOf, setEnding, endsWithWinner, computeStats, pointsText, serviceBox, lastShotIsVolley, type Point, type Setup, type Who } from "../../web/src/matchStats";

const P = (w: Who, s: Who, extra: Partial<Point> = {}): Point => ({ w, s, f1: true, k: "win", by: w, len: 4, ...extra });
const play = (setup: Setup, seq: Who[]) => { let st = initial(setup); for (const w of seq) st = step(setup, st, w); return st; };
const rep = (w: Who, n: number): Who[] => Array(n).fill(w);

describe("statistiques de match en direct", () => {
  it("un jeu se gagne à 4 points avec 2 d'écart, le serveur change", () => {
    const s = defaultSetup();
    const st = play(s, rep("me", 4));
    expect(st.gm).toBe(1);
    expect(serverOf(st)).toBe("opp");
    const d = play(s, [...rep("me", 3), ...rep("opp", 3)]);
    expect(pointsText(s, d)).toEqual(["40", "40"]);
    expect(play(s, [...rep("me", 3), ...rep("opp", 3), "me"]).gm).toBe(0);
    expect(play(s, [...rep("me", 3), ...rep("opp", 3), "me", "me"]).gm).toBe(1);
  });
  it("sans avantage : le point décisif à 40-40", () => {
    const s = { ...defaultSetup(), noAd: true };
    expect(play(s, [...rep("me", 3), ...rep("opp", 3), "opp"]).go).toBe(1);
  });
  it("jeu décisif à 6-6, rotation du service, puis set et match", () => {
    const s = { ...defaultSetup(), bestOf: 1 as const };
    let st = initial(s);
    for (let g = 0; g < 5; g++) { st = play(s, []); }
    // 5-5 puis 6-5 puis 6-6
    st = initial(s);
    const games: Who[] = ["me", "opp", "me", "opp", "me", "opp", "me", "opp", "me", "opp", "me", "opp"];
    for (const g of games) for (const w of rep(g, 4)) st = step(s, st, w);
    expect(st.tb).toBe(true);
    const first = serverOf(st);
    st = step(s, st, "me");
    expect(serverOf(st)).toBe(first === "me" ? "opp" : "me");
    st = step(s, st, "me");
    expect(serverOf(st)).toBe(first === "me" ? "opp" : "me");
    st = step(s, st, "me");
    expect(serverOf(st)).toBe(first);
    for (let i = 0; i < 4; i++) st = step(s, st, "me");
    expect(st.done).toBe(true);
    expect(st.winner).toBe("me");
    expect(st.sets[0]).toMatchObject({ m: 7, o: 6 });
  });
  it("super jeu décisif à 10 au set décisif", () => {
    const s = { ...defaultSetup(), bestOf: 3 as const, finalMtb: true };
    let st = initial(s);
    for (const w of ["me", "opp", "me", "opp"] as Who[]) {
      // un set 6-0 pour chacun
      for (let g = 0; g < 6; g++) for (const x of rep(w, 4)) st = step(s, st, x);
      if (w === "opp") break;
      if (w === "me") continue;
    }
    expect(st.setsM).toBe(1);
    expect(st.setsO).toBe(1);
    expect(st.mtb).toBe(true);
    for (let i = 0; i < 10; i++) st = step(s, st, "opp");
    expect(st.done).toBe(true);
    expect(st.winner).toBe("opp");
  });
  it("la boîte de service dépend du serveur et du côté", () => {
    const a = serviceBox("me", true);
    expect(a.x2).toBeCloseTo(5.485);
    expect(a.y2).toBeCloseTo(11.885);
    const b = serviceBox("opp", true);
    expect(b.x1).toBeCloseTo(5.485);
    expect(b.y1).toBeCloseTo(11.885);
  });
  it("service : dedans ou faute selon l'endroit touché", () => {
    expect(judgeServe("me", true, 3, 8).ok).toBe(true);
    expect(judgeServe("me", true, 8, 8).ok).toBe(false);
    expect(judgeServe("me", true, 3, 3).ok).toBe(false);
    const z = judgeServe("me", true, 5, 8);
    expect(z.ok && z.z).toBe("T");
  });
  it("échange : bon, faute (dehors) ou correction", () => {
    // moi au service, balle 0 = service ; balle 1 = retour de l'adversaire, doit tomber en bas (mon côté)
    expect(judgeRally("me", 1, 5, 18)).toMatchObject({ kind: "in", shooter: "opp" });
    expect(judgeRally("me", 1, 5, 2)).toMatchObject({ kind: "same" });
    expect(judgeRally("me", 1, 5, 25)).toMatchObject({ kind: "out", shooter: "opp" });
    expect(judgeRally("me", 2, 5, 25)).toMatchObject({ kind: "out", shooter: "me" });
    expect(judgeRally("me", 2, 5, 5)).toMatchObject({ kind: "in", shooter: "me" });
  });
  it("terrain orange (18 m) : lignes plus proches", () => {
    const o = COURTS.orange;
    expect(judgeServe("me", true, 3.5, 8, o).ok).toBe(true);   // dans la boîte orange (4,5 m)
    expect(judgeServe("me", true, 3.5, 6, o).ok).toBe(false);  // au-delà de la ligne de service orange
    expect(judgeRally("me", 1, 5, 21.5, o).kind).toBe("out");  // dehors sur 18 m, dedans sur 23,77 m
    expect(judgeRally("me", 1, 5, 21.5).kind).toBe("in");
  });
  it("zones : où tombent les balles, points gagnés par zone, fautes", () => {
    const c = COURTS.normal;
    expect(zoneOf(5.5, 1, c)).toMatchObject({ depth: 2, lane: 1, side: "T" });
    expect(zoneOf(2, 9, c)).toMatchObject({ depth: 0, lane: 0 });
    const pts: Point[] = [
      // moi au service : service sur la T, retour adverse long, ma balle chez l'adversaire au fond à droite, point gagné
      P("me", "me", { len: 3, t: [[5, 8], [5.5, 22], [8.5, 2]], z: "T" }),
      // faute directe de l'adversaire, dehors sur le côté
      P("me", "me", { k: "ue", by: "opp", len: 2, t: [[3, 8], [5, 20]], f: [10.5, 3], fk: "out" }),
      // faute au filet de moi
      P("opp", "me", { k: "ue", by: "me", len: 2, t: [[3, 8], [5, 20]], fk: "net" }),
    ];
    const st = computeStats(defaultSetup(), pts);
    expect(st.zones.me.serve.reduce((a, x) => a + x.n, 0)).toBe(3);
    expect(st.zones.me.rally[2 * 3 + 2]).toEqual({ n: 1, won: 1 });
    expect(st.zones.opp.ret.reduce((a, x) => a + x.n, 0)).toBe(3);
    expect(st.errs.opp.wide).toBe(1);
    expect(st.errs.me.net).toBe(1);
  });
  it("statistiques : service, retour, fautes, points importants", () => {
    const s = defaultSetup();
    const pts: Point[] = [
      P("me", "me", { k: "ace", len: 1, z: "T", by: "me" }),
      P("opp", "me", { f1: false, k: "df", len: 0, by: "me" }),
      P("me", "me", { k: "ue", w: "me", by: "opp", shot: "cd", len: 5 }),
      P("opp", "me", { k: "win", by: "opp", shot: "rv", len: 9 }),
    ];
    const st = computeStats(s, pts);
    expect(st.total).toBe(4);
    expect(st.me.aces).toBe(1);
    expect(st.me.df).toBe(1);
    expect(st.opp.ue).toBe(1);
    expect(st.opp.shots.cd.e).toBe(1);
    expect(st.me.first).toBe(3);
    expect(st.me.secondN).toBe(1);
    expect(st.me.zones.T.won).toBe(1);
    expect(st.longest).toBe(9);
    expect(st.momentum).toEqual([1, 0, 1, 0]);
    expect(replay(s, pts).st.gm + replay(s, pts).st.go).toBeGreaterThanOrEqual(0);
  });
  it("schémas : montée sur balle courte, passing-shot, amorti, fixation, débordement progressif", () => {
    const setup = defaultSetup();
    const ids = (pt: Point) => schemasOf(setup, pt, true).map((x) => x.who + ":" + x.id);
    // « moi » est en bas (y grand), l'adversaire en haut ; les balles de l'un retombent chez l'autre
    // l'adversaire sert, je retourne, il joue court, j'attaque, il répond court, je suis au filet
    const montee: Point = P("me", "opp", { by: "me", t: [[3, 15], [6, 3], [5, 13], [4, 3], [5, 12.5], [3, 2]] });
    expect(ids(montee)).toContain("me:appr_short");
    // service-volée : le serveur monte directement (il volleye le retour près du filet)
    const sv: Point = P("opp", "opp", { by: "opp", t: [[3, 15], [6, 9], [7, 17]], v: [1] });
    expect(ids(sv)).toContain("opp:appr_direct");
    // amorti joué depuis le fond : je suis au fond, la balle retombe tout près du filet
    const am: Point = P("me", "opp", { by: "me", t: [[3, 15], [6, 2], [4, 20], [5, 10.5]] });
    expect(ids(am)).toContain("me:drop");
    // lob déclaré par le coach
    expect(ids({ ...am, shot: "lo" })).toContain("me:lob");
    // passing-shot : l'adversaire monte au filet (volée), je le passe long de ligne
    const pas: Point = P("me", "opp", { by: "me", t: [[3, 15], [6, 9], [8, 18], [1.5, 2]], v: [1] });
    expect(ids(pas).some((x) => x.endsWith("passing"))).toBe(true);
    // fixation (deux balles à droite) puis débordement à gauche
    const fix: Point = P("me", "opp", { by: "me", t: [[3, 15], [8.5, 3], [8.5, 19], [8.8, 3], [8.7, 19], [2, 3], [3, 19], [1.5, 3]] });
    expect(ids(fix)).toContain("me:fix");
    // débordement progressif : trois balles de plus en plus ouvertes du même côté
    const prog: Point = P("me", "opp", { by: "me", t: [[3, 15], [7.5, 3], [6.2, 19], [8.8, 3], [8.4, 19], [10, 3], [9.8, 19]] });
    expect(ids(prog)).toContain("me:progr");
  });
  it("3D : le joueur reste au filet après une volée et le smash est une frappe haute", () => {
    const setup = defaultSetup();
    // l'adversaire volleye au filet puis le point se termine par un smash de « moi »
    const pt: Point = P("me", "opp", { by: "me", shot: "sm", t: [[3, 15], [6, 9], [8, 18], [4, 2]], v: [1] });
    const r = build(setup, pt, true)!;
    const last = r.contacts[r.contacts.length - 1];
    expect(last.smash).toBe(true);
    expect(last.z).toBeGreaterThan(2);
    const volleyer = r.contacts.find((c) => c.volley)!;
    const net = playerAt(volleyer.who, r, courtOf(setup), "opp", volleyer.t);
    const later = playerAt(volleyer.who, r, courtOf(setup), "opp", r.dur);
    expect(Math.abs(later.y - net.y)).toBeLessThan(0.5); // il ne retourne PAS au fond après une volée
    expect(schemasOf(setup, pt, true).some((x) => x.id === "smash")).toBe(true);
  });
  it("commentateurs : des phrases dans l'ordre, deux voix, la fin du point est annoncée", () => {
    const setup = defaultSetup();
    const pt: Point = P("me", "me", { by: "me", len: 4, t: [[2.9, 8.8], [5.5, 19.9], [7.8, 4.2], [3.6, 20.8]] });
    const r = build(setup, pt, true)!;
    const lines = commentary(setup, pt, true, r, { me: "", opp: "Adversaire" });
    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(lines[0].text).toContain("au service");
    expect(lines.some((l) => l.text.includes("Coup gagnant"))).toBe(true);
    expect(new Set(lines.map((l) => l.voice)).size).toBe(2);
    expect(COMMENTATORS.length).toBe(2);
    for (let i = 1; i < lines.length; i++) expect(lines[i].t).toBeGreaterThanOrEqual(lines[i - 1].t + 0.89);
    expect(lines[lines.length - 1].t).toBeLessThan(r.dur);
  });
  it("3D : le joueur frappe toujours à la même distance du rebond", () => {
    const setup = defaultSetup();
    const pt: Point = P("opp", "me", { len: 4, k: "win", by: "opp", t: [[3, 8], [5.5, 20], [8, 6], [3, 19]] });
    const r = build(setup, pt, true)!;
    // contact k+1 = frappe de la balle qui a rebondi en k
    // (le retour de service, k = 0, a sa propre place : près du milieu derrière la ligne de fond)
    for (let k = 1; k < 3; k++) {
      const b = r.bounces[k];
      const c = r.contacts[k + 1];
      expect(Math.hypot(c.x - b.x, c.y - b.y)).toBeCloseTo(HIT_DIST, 1);
    }
  });
  it("3D : la balle passe au-dessus du filet, rebondit où on a touché, ne passe jamais sous le sol", () => {
    const setup = defaultSetup();
    const pt: Point = P("opp", "me", { len: 4, k: "win", by: "opp", t: [[3, 8], [5.5, 20], [8, 6], [3, 19]] });
    const r = build(setup, pt, true)!;
    expect(r).toBeTruthy();
    expect(r.bounces[0].x).toBeCloseTo(3);
    expect(r.bounces.length).toBe(4);
    expect(Math.min(...r.samples.map((s) => s.z))).toBeGreaterThanOrEqual(0);
    // hauteur au moment de franchir le filet (premier passage)
    const i = r.samples.findIndex((s, k) => k > 0 && (r.samples[k - 1].y - 11.885) * (s.y - 11.885) <= 0);
    expect(r.samples[i].z).toBeGreaterThan(0.9);
    expect(r.dur).toBeGreaterThan(2);
    expect(flightTime({ x: 5, y: 22, z: 0.9 }, { x: 5, y: 3, z: 0.03 }, 24)).toBeGreaterThan(19 / 24 - 0.01);
  });
  it("schémas : croisé, long de ligne, contre-pied", () => {
    const setup = defaultSetup();
    const pts: Point[] = [P("me", "me", { len: 5, k: "win", by: "me", t: [[3, 8], [7, 19], [3, 6], [8.8, 20], [2, 5]] })];
    const b = balls(setup, pts[0], true)!;
    expect(b.length).toBe(5);
    expect(b[0].label).toContain("Service");
    expect(patterns(setup, pts).find((x) => x.id === "serve1")!.me.n).toBe(1);
  });
  it("fin du point : coup gagnant ou faute, le gagnant du point ne change pas", () => {
    const p = P("opp", "me", { k: "ue", by: "me", len: 3 });
    const w = setEnding(p, "win");
    expect(w).toMatchObject({ k: "win", by: "opp", w: "opp" });
    expect(endsWithWinner(w)).toBe(true);
    expect(setEnding(w, "fe")).toMatchObject({ k: "fe", by: "me", w: "opp" });
    expect(endsWithWinner(P("me", "me", { k: "ace", len: 1 }))).toBe(true);
    expect(setEnding(P("me", "me", { k: "ace" }), "ue").k).toBe("ace");
  });
  it("volée : le toucher est accepté n'importe où du côté de l'autre joueur, jamais de son propre côté", () => {
    // balle 1 frappée par « opp » (serveur « me ») : volleyée par « me », donc contact côté « me » (y grand)
    expect(judgeRally("me", 1, 5, 14, undefined, true)).toMatchObject({ kind: "in", shooter: "opp" });
    expect(judgeRally("me", 1, 12, 20, undefined, true)).toMatchObject({ kind: "in" }); // même hors du court
    expect(judgeRally("me", 1, 5, 6, undefined, true)).toMatchObject({ kind: "same" }); // mauvais côté
  });
  it("volée : pas de rebond dans la trajectoire, le joueur frappe tout de suite au point noté", () => {
    const setup = defaultSetup();
    // service de « me », retour de « opp » volleyé par « me » près du filet (balle 1 sans rebond), puis volée qui retombe
    const p: Point = P("me", "me", { len: 3, k: "win", by: "me", t: [[3, 6], [4, 15], [7, 4]], v: [1] });
    const r = build(setup, p, true)!;
    expect(r).toBeTruthy();
    expect(r.bounces.length).toBe(2); // service + volée : la balle 1 n'a pas rebondi
    expect(r.contacts[2]).toMatchObject({ who: "me", volley: true });
    expect(Math.abs(r.contacts[2].y - 15)).toBeLessThan(0.01);
    expect(r.contacts[2].z).toBeGreaterThan(0.9);
    const b = balls(setup, p, true)!;
    expect(b[1].volley).toBe(true);
    expect(patterns(setup, [p]).find((x) => x.id === "volley")!.me.n).toBe(1);
  });
  it("volée : le dernier coup est une volée, et les zones ignorent le contact sans rebond", () => {
    expect(lastShotIsVolley({ t: [[3, 6], [4, 15], [7, 4]], v: [1], k: "win" })).toBe(true);
    expect(lastShotIsVolley({ t: [[3, 6], [4, 15]], v: [1], k: "ue" })).toBe(true); // faute de celui qui volleye
    expect(lastShotIsVolley({ t: [[3, 6], [4, 15], [7, 4]], k: "win" })).toBe(false);
    const setup = defaultSetup();
    const p: Point = P("me", "me", { len: 3, k: "win", by: "me", t: [[3, 6], [4, 15], [7, 4]], v: [1] });
    const st = computeStats(setup, [p]);
    const rallyBalls = st.zones.me.rally.reduce((a, c) => a + c.n, 0) + st.zones.opp.rally.reduce((a, c) => a + c.n, 0) + st.zones.me.ret.reduce((a, c) => a + c.n, 0) + st.zones.opp.ret.reduce((a, c) => a + c.n, 0);
    expect(rallyBalls).toBe(1); // seule la balle qui a rebondi compte
  });
});

describe("rejeu 3D : retour de service et volée gagnante", () => {
  it("le relanceur attend près du couloir derrière la ligne de fond ; après une volée gagnante il reste au filet", () => {
    const s = defaultSetup();
    const court = courtOf(s);
    const ret = build(s, { w: "me", s: "me", f1: true, k: "win", by: "me", len: 3, t: [[9.2, 6], [3, 16], [6, 4]] } as any, true)!;
    const first = ret.contacts.find((c) => c.who === "opp")!;
    expect(Math.abs(first.x - 9.6)).toBeLessThan(1);
    expect(first.y).toBeLessThan(0);
    const wait = playerAt("opp", ret, court, "me", 0);
    expect(Math.abs(wait.x - first.x)).toBeLessThan(0.01);
    const vol = build(s, { w: "opp", s: "me", f1: true, k: "win", by: "opp", len: 3, t: [[7, 6], [3, 16], [5, 9]], v: [2] } as any, true)!;
    const vc = vol.contacts.find((c) => c.who === "opp" && c.volley)!;
    expect(vc).toBeTruthy();
    const end = playerAt("opp", vol, court, "me", vol.dur - 0.05);
    expect(Math.abs(end.y - vc.y)).toBeLessThan(0.5);
  });
});
