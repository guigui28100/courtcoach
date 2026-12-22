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

describe("Présences d'un stage (coach seul)", () => {
  let app: INestApplication; let prisma: PrismaService; const A: Record<string, ReturnType<typeof request.agent>> = {};
  async function clean() { await prisma.auditLog.deleteMany(); await prisma.refreshToken.deleteMany(); await prisma.clubEvent.deleteMany(); await prisma.clubSetting.deleteMany(); await prisma.lessonRequest.deleteMany(); await prisma.user.deleteMany(); }
  async function login(key: string, role: Role) {
    const email = `${key}@exemple.fr`; await prisma.user.create({ data: { email, role, firstName: key, passwordHash: await hash(PASSWORD) } });
    A[key] = request.agent(app.getHttpServer()); await A[key].post("/api/auth/login").set(ORIGIN).send({ email, password: PASSWORD }).expect((r) => { if (r.status !== 200) throw new Error(JSON.stringify(r.body)); });
  }

  beforeAll(async () => {
    app = await createApp(); await app.init(); prisma = app.get(PrismaService); await clean();
    for (const [k, r] of [["coach", Role.COACH], ["president", Role.PRESIDENT], ["bureau", Role.BUREAU], ["entraineur", Role.TRAINER], ["adulte", Role.ADULT], ["parent", Role.GUARDIAN]] as [string, Role][]) await login(k, r);
  });
  afterAll(async () => { await clean(); await app.close(); });

  it("le coach enregistre puis retrouve les présences (la plus récente est gardée telle quelle)", async () => {
    expect((await A.coach.get("/api/club/stage").set(ORIGIN).expect(200)).body.data).toBeNull();
    const data = { people: [{ id: "a", type: "child", nom: "X", pre: "Zoé", days: {} }], days: ["2026-12-21", "pas-une-date"], title: "Stage Noël", pres: { "a|2026-12-21|m": 1 }, paid: {}, notes: {}, t: 123 };
    await A.coach.put("/api/club/stage").set(ORIGIN).send({ data }).expect(200);
    const r = (await A.coach.get("/api/club/stage").set(ORIGIN).expect(200)).body;
    expect(r.data.people).toHaveLength(1); expect(r.data.days).toEqual(["2026-12-21"]); expect(r.data.t).toBe(123); expect(r.data.pres["a|2026-12-21|m"]).toBe(1);
  });
  it("personne d'autre n'y a accès (président, bureau, entraîneur, adulte, parent, non connecté)", async () => {
    for (const k of ["president", "bureau", "entraineur", "adulte", "parent"]) {
      await A[k].get("/api/club/stage").set(ORIGIN).expect(403);
      await A[k].put("/api/club/stage").set(ORIGIN).send({ data: { people: [] } }).expect(403);
    }
    await request(app.getHttpServer()).get("/api/club/stage").set(ORIGIN).expect(401);
  });
});

