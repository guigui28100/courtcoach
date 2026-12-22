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

describe("Formulaires libres (stages, animations)", () => {
  let app: INestApplication; let prisma: PrismaService; const A: Record<string, ReturnType<typeof request.agent>> = {};
  let id = "", slug = "";
  const http = () => request(app.getHttpServer());
  async function clean() { await prisma.formResponse.deleteMany(); await prisma.customForm.deleteMany(); await prisma.auditLog.deleteMany(); await prisma.refreshToken.deleteMany(); await prisma.user.deleteMany(); }
  async function login(key: string, role: Role) {
    const email = `${key}@exemple.fr`; await prisma.user.create({ data: { email, role, firstName: key, passwordHash: await hash(PASSWORD) } });
    A[key] = request.agent(app.getHttpServer()); await A[key].post("/api/auth/login").set(ORIGIN).send({ email, password: PASSWORD }).expect(200);
  }
  beforeAll(async () => {
    app = await createApp(); await app.init(); prisma = app.get(PrismaService); await clean();
    for (const [k, r] of [["coach", Role.COACH], ["president", Role.PRESIDENT], ["bureau", Role.BUREAU], ["entraineur", Role.TRAINER], ["adulte", Role.ADULT], ["parent", Role.GUARDIAN]] as [string, Role][]) await login(k, r);
  });
  afterAll(async () => { await clean(); await app.close(); });

  const person = (over: Record<string, unknown> = {}) => ({ firstName: "Zoé", lastName: "Martin", birthDate: "2015-03-02", formulaId: "jour", variantId: "v2", slots: ["j1", "j3"], answers: { niveau: "débutant" }, ...over });
  const body = (people: unknown[], over: Record<string, unknown> = {}) => ({ data: { contact: { firstName: "Anne", lastName: "Martin", email: "anne@exemple.fr", phone: "0612345678" }, people, consent: { policy: true }, ...over } });

  it("le coach crée un stage, règle les prix et ouvre", async () => {
    const c = (await A.coach.post("/api/forms").set(ORIGIN).send({ title: "Stage de Noël", template: "stage" }).expect(201)).body; id = c.id; slug = c.slug;
    expect(slug).toMatch(/^stage-de-noel-/);
    const cfg = (await A.coach.get(`/api/forms/admin/${id}`).set(ORIGIN).expect(200)).body.config;
    cfg.open = true; cfg.discounts = [0, 10, 10]; cfg.personFields.push({ id: "bus", label: "Utilise le bus ?", type: "yesno", required: true, options: [] });
    cfg.formulas.forEach((f: any) => f.variants.forEach((v: any) => { v.price = 50; }));
    await A.coach.put(`/api/forms/admin/${id}`).set(ORIGIN).send({ data: cfg }).expect(200);
  });
  it("une famille répond sans compte ; le prix est recalculé et les réponses libres vérifiées", async () => {
    await http().post(`/api/forms/public/${slug}`).set(ORIGIN).send(body([person()])).expect(400); // question obligatoire
    const a = { niveau: "débutant", bus: "oui" };
    const ok = await http().post(`/api/forms/public/${slug}`).set(ORIGIN).send(body([person({ answers: a }), person({ firstName: "Léo", answers: a, price: 1 })])).expect(201);
    expect(ok.body.total).toBe(95); expect(ok.body.lines.map((l: any) => l.final)).toEqual([50, 45]);
    await http().post(`/api/forms/public/${slug}`).set(ORIGIN).send(body([person({ answers: a, slots: ["j1"] })])).expect(400); // mauvais nombre de créneaux
    await http().post(`/api/forms/public/${slug}`).set(ORIGIN).send(body([person({ answers: a })], { consent: {} })).expect(400);
    expect((await http().get(`/api/forms/public/${slug}`).set(ORIGIN).expect(200)).body.closed).toBe("");
    await http().get("/api/forms/public/inconnu").set(ORIGIN).expect(404);
  });
  it("fermé, date dépassée ou complet : refus", async () => {
    const cfg = (await A.coach.get(`/api/forms/admin/${id}`).set(ORIGIN).expect(200)).body.config; const a = { niveau: "x", bus: "non" };
    await A.coach.put(`/api/forms/admin/${id}`).set(ORIGIN).send({ data: { ...cfg, closeDate: "2020-01-01" } }).expect(200);
    await http().post(`/api/forms/public/${slug}`).set(ORIGIN).send(body([person({ answers: a })])).expect(403);
    await A.coach.put(`/api/forms/admin/${id}`).set(ORIGIN).send({ data: { ...cfg, closeDate: "", maxResponses: 1 } }).expect(200);
    await http().post(`/api/forms/public/${slug}`).set(ORIGIN).send(body([person({ answers: a })])).expect(403);
    await A.coach.put(`/api/forms/admin/${id}`).set(ORIGIN).send({ data: { ...cfg, open: false } }).expect(200);
    await http().post(`/api/forms/public/${slug}`).set(ORIGIN).send(body([person({ answers: a })])).expect(403);
    expect(await prisma.formResponse.count()).toBe(1);
  });
  it("seul le coach crée, règle et lit", async () => {
    const list = (await A.coach.get(`/api/forms/admin/${id}`).set(ORIGIN).expect(200)).body.responses; expect(list).toHaveLength(1);
    await A.coach.patch(`/api/forms/admin/${id}/responses/${list[0].id}`).set(ORIGIN).send({ status: "PLACED" }).expect(200);
    for (const k of ["president", "bureau", "entraineur", "adulte", "parent"]) {
      await A[k].get("/api/forms").set(ORIGIN).expect(403);
      await A[k].post("/api/forms").set(ORIGIN).send({ title: "x", template: "stage" }).expect(403);
      await A[k].get(`/api/forms/admin/${id}`).set(ORIGIN).expect(403);
      await A[k].put(`/api/forms/admin/${id}`).set(ORIGIN).send({ data: {} }).expect(403);
      await A[k].delete(`/api/forms/admin/${id}`).set(ORIGIN).expect(403);
    }
    await http().get("/api/forms").set(ORIGIN).expect(401);
    await A.coach.delete(`/api/forms/admin/${id}`).set(ORIGIN).expect(200);
    expect(await prisma.formResponse.count()).toBe(0); // supprimées avec le formulaire
  });
});
