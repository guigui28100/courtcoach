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

describe("Disponibilités des joueurs (sondage public, lecture par le coach seul)", () => {
  let app: INestApplication; let prisma: PrismaService; const A: Record<string, ReturnType<typeof request.agent>> = {};
  const http = () => request(app.getHttpServer());
  async function clean() { await prisma.clubSetting.deleteMany({ where: { key: { startsWith: "dispo:" } } }); await prisma.auditLog.deleteMany(); await prisma.refreshToken.deleteMany(); await prisma.user.deleteMany(); }
  async function login(key: string, role: Role) {
    const email = `${key}@exemple.fr`; await prisma.user.create({ data: { email, role, firstName: key, passwordHash: await hash(PASSWORD) } });
    A[key] = request.agent(app.getHttpServer()); await A[key].post("/api/auth/login").set(ORIGIN).send({ email, password: PASSWORD }).expect(200);
  }
  beforeAll(async () => {
    app = await createApp(); await app.init(); prisma = app.get(PrismaService); await clean();
    for (const [k, r] of [["coach", Role.COACH], ["president", Role.PRESIDENT], ["bureau", Role.BUREAU], ["entraineur", Role.TRAINER], ["adulte", Role.ADULT], ["parent", Role.GUARDIAN]] as [string, Role][]) await login(k, r);
  });
  afterAll(async () => { await clean(); await app.close(); });

  it("tout le monde peut lire les rencontres d'un sondage, mais un sondage inconnu n'existe pas", async () => {
    const p = (await http().get("/api/dispo/35m1").set(ORIGIN).expect(200)).body;
    expect(p.matches).toHaveLength(5); expect(p.matches[0].id).toBe("2027-01-10");
    await http().get("/api/dispo/inconnu").set(ORIGIN).expect(404);
    await http().get("/api/dispo/__proto__").set(ORIGIN).expect(404);
    await http().post("/api/dispo/inconnu").set(ORIGIN).send({ name: "Paul", answers: { "2027-01-10": "y" } }).expect(404);
  });

  it("un joueur répond sans compte ; une nouvelle réponse remplace l'ancienne (même prénom, accents et majuscules ignorés)", async () => {
    await http().post("/api/dispo/35m1").set(ORIGIN).send({ name: "Éric", answers: { "2027-01-10": "y", "2027-01-17": "n" } }).expect(201);
    await http().post("/api/dispo/35m1").set(ORIGIN).send({ name: "eric", answers: { "2027-01-10": "m", "2027-01-24": "y" } }).expect(201);
    await http().post("/api/dispo/35m1").set(ORIGIN).send({ name: "Paul", answers: { "2027-01-10": "y", "2027-02-28": "n" } }).expect(201);
    const r = (await A.coach.get("/api/dispo/35m1/results").set(ORIGIN).expect(200)).body;
    expect(r.rows.map((x: any) => x.name)).toEqual(["eric", "Paul"]);
    expect(r.rows[0].a).toEqual({ "2027-01-10": "m", "2027-01-24": "y" });
  });

  it("les réponses sont vérifiées : prénom obligatoire et sans chiffres, au moins une réponse, seulement des matchs et des choix connus", async () => {
    const post = (b: object) => http().post("/api/dispo/35m1").set(ORIGIN).send(b);
    await post({ name: "", answers: { "2027-01-10": "y" } }).expect(400);
    await post({ name: "Paul2", answers: { "2027-01-10": "y" } }).expect(400);
    await post({ name: "<b>Paul</b>", answers: { "2027-01-10": "y" } }).expect(400);
    await post({ name: "Luc", answers: {} }).expect(400);
    await post({ name: "Luc", answers: { "2027-03-07": "y", "2027-01-10": "oui" } }).expect(400); // match d'une autre équipe + choix inconnu
    await post({ name: "Luc", answers: "y" }).expect(400);
    const n = (await A.coach.get("/api/dispo/35m1/results").set(ORIGIN)).body.rows.length; expect(n).toBe(2);
  });

  it("seul le COACH lit les réponses, en supprime une ou les efface toutes (403 pour tous les autres, 401 sans connexion)", async () => {
    await http().get("/api/dispo/35m1/results").set(ORIGIN).expect(401);
    await http().get("/api/dispo").set(ORIGIN).expect(401);
    for (const k of ["president", "bureau", "entraineur", "adulte", "parent"]) {
      await A[k].get("/api/dispo/35m1/results").set(ORIGIN).expect(403);
      await A[k].get("/api/dispo").set(ORIGIN).expect(403);
      await A[k].delete("/api/dispo/35m1/results").set(ORIGIN).expect(403);
      await A[k].delete("/api/dispo/35m1/results/paul").set(ORIGIN).expect(403);
    }
    expect((await A.coach.get("/api/dispo").set(ORIGIN).expect(200)).body.map((p: any) => p.slug)).toEqual(["35m1", "35m2"]);
    await A.coach.delete("/api/dispo/35m1/results/paul").set(ORIGIN).expect(200);
    expect((await A.coach.get("/api/dispo/35m1/results").set(ORIGIN)).body.rows.map((x: any) => x.name)).toEqual(["eric"]);
    await A.coach.delete("/api/dispo/35m1/results").set(ORIGIN).expect(200);
    expect((await A.coach.get("/api/dispo/35m1/results").set(ORIGIN)).body.rows).toEqual([]);
  });

  it("les deux équipes sont séparées et la tâche de nettoyage efface les réponses de plus de 12 mois", async () => {
    await http().post("/api/dispo/35m2").set(ORIGIN).send({ name: "Marc", answers: { "2027-03-07": "y" } }).expect(201);
    await http().post("/api/dispo/35m1").set(ORIGIN).send({ name: "Marc", answers: { "2027-01-10": "y" } }).expect(201);
    expect((await A.coach.get("/api/dispo/35m2/results").set(ORIGIN)).body.rows).toHaveLength(1);
    const key = "dispo:35m1:marc", row = await prisma.clubSetting.findUnique({ where: { key } });
    await prisma.clubSetting.update({ where: { key }, data: { value: { ...(row!.value as object), updatedAt: "2025-01-01T00:00:00.000Z" } } });
    // on appelle directement le service de nettoyage (la route du cron exige un secret)
    const svc: any = app.get((await import("../src/videos/videos.service")).VideosService); const out = await svc.purgeExpired();
    expect(out.disponibilites).toBe(1);
    expect((await A.coach.get("/api/dispo/35m1/results").set(ORIGIN)).body.rows).toEqual([]);
    expect((await A.coach.get("/api/dispo/35m2/results").set(ORIGIN)).body.rows).toHaveLength(1);
  });
});
