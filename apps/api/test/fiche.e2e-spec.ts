import { INestApplication } from "@nestjs/common";
import { hash } from "@node-rs/argon2";
import request from "supertest";
import { Role } from "@prisma/client";
import { createApp } from "../src/app.factory";
import { PrismaService } from "../src/prisma/prisma.service";

process.env.NODE_ENV = "test";
process.env.WEB_ORIGIN = "http://localhost:5173";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-test-secret-test-secret-123456";
const ORIGIN = { Origin: "http://localhost:5173" };
const PASSWORD = "un-mot-de-passe-solide-1";

describe("Fiche annuelle du joueur", () => {
  let app: INestApplication; let prisma: PrismaService; const A: Record<string, ReturnType<typeof request.agent>> = {}; let p1: string, p2: string;
  async function login(key: string, role: Role) {
    const email = `${key}@exemple.fr`; const u = await prisma.user.create({ data: { email, role, passwordHash: await hash(PASSWORD) } });
    A[key] = request.agent(app.getHttpServer()); await A[key].post("/api/auth/login").set(ORIGIN).send({ email, password: PASSWORD }).expect(200); return u.id;
  }
  async function clean() { await prisma.auditLog.deleteMany(); await prisma.refreshToken.deleteMany(); await prisma.player.deleteMany(); await prisma.consent.deleteMany(); await prisma.playerAccess.deleteMany(); await prisma.user.deleteMany(); }
  beforeAll(async () => {
    app = await createApp(); await app.init(); prisma = app.get(PrismaService); await clean();
    await login("coach", Role.COACH); await login("adulte", Role.ADULT); await login("trainer", Role.TRAINER);
    const par = await login("parent", Role.GUARDIAN); await login("autre", Role.GUARDIAN);
    p1 = (await A.coach.post("/api/players").set(ORIGIN).send({ firstName: "Léo" }).expect(201)).body.id;
    p2 = (await A.coach.post("/api/players").set(ORIGIN).send({ firstName: "Nina" }).expect(201)).body.id;
    await prisma.playerAccess.create({ data: { userId: par, playerId: p1, relation: "parent" } });
  });
  afterAll(async () => { await clean(); await app.close(); });

  const url = (id: string, season = "2026-2027") => `/api/players/${id}/fiche/${season}`;
  it("lecture et écriture : coach et entraîneur de CE joueur seulement", async () => {
    await A.adulte.get(url(p1)).set(ORIGIN).expect(403);
    await A.parent.get(url(p1)).set(ORIGIN).expect(403);
    await A.parent.put(url(p1)).set(ORIGIN).send({ fields: { synthese: "x" } }).expect(403);
    await A.trainer.get(url(p1)).set(ORIGIN).expect(404); // pas coché pour cet entraîneur
    expect((await A.coach.get(url(p1)).set(ORIGIN).expect(200)).body.fields).toEqual({});
  });
  it("le coach enregistre et relit ses textes ; un texte vide est retiré", async () => {
    await A.coach.put(url(p1)).set(ORIGIN).send({ fields: { synthese: "  Très bon sens du jeu  ", prio1: "Service", prio2: "" } }).expect(200);
    expect((await A.coach.get(url(p1)).set(ORIGIN).expect(200)).body.fields).toEqual({ synthese: "Très bon sens du jeu", prio1: "Service" });
    expect((await A.coach.get(url(p2)).set(ORIGIN).expect(200)).body.fields).toEqual({}); // un autre joueur n'est pas touché
  });
  it("refus : saison, clé ou texte invalides", async () => {
    await A.coach.put(url(p1, "abc")).set(ORIGIN).send({ fields: {} }).expect(400);
    await A.coach.put(url(p1)).set(ORIGIN).send({ fields: { "mauvaise clé!": "x" } }).expect(400);
    await A.coach.put(url(p1)).set(ORIGIN).send({ fields: { synthese: "x".repeat(1501) } }).expect(400);
  });
  it("un calendrier semaine par semaine peut être plus long qu'un texte ordinaire", async () => {
    const cal = Array.from({ length: 33 }, () => "ent|Entraînement + stage de la semaine (texte volontairement long)").join("\n");
    await A.coach.put(url(p1)).set(ORIGIN).send({ fields: { progT3: cal } }).expect(200);
    await A.coach.put(url(p1)).set(ORIGIN).send({ fields: { synthese: cal } }).expect(400); // les autres champs restent à 1 500
  });
  it("les textes disparaissent avec la fiche du joueur", async () => {
    await A.coach.delete(`/api/players/${p1}`).set(ORIGIN).expect(204);
    expect(await prisma.clubSetting.count({ where: { key: { startsWith: `fiche:${p1}:` } } })).toBe(0);
  });
});
