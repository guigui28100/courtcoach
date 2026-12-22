import { INestApplication } from "@nestjs/common";
import { hash } from "@node-rs/argon2";
import request from "supertest";
import { Role } from "@prisma/client";
import { createApp } from "../src/app.factory";
import { PrismaService } from "../src/prisma/prisma.service";
import { DEFAULT_CONFIG, priceLines, totalOf } from "../src/inscriptions/config";

process.env.NODE_ENV = "test";
process.env.WEB_ORIGIN = "http://localhost:5173";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-test-secret-test-secret-123456";
const ORIGIN = { Origin: "http://localhost:5173" };
const PASSWORD = "un-mot-de-passe-solide-1";

describe("Inscriptions des adhérents", () => {
  let app: INestApplication; let prisma: PrismaService; const A: Record<string, ReturnType<typeof request.agent>> = {};
  const http = () => request(app.getHttpServer());
  async function clean() { await prisma.registration.deleteMany(); await prisma.auditLog.deleteMany(); await prisma.refreshToken.deleteMany(); await prisma.clubSetting.deleteMany(); await prisma.user.deleteMany(); }
  async function login(key: string, role: Role) {
    const email = `${key}@exemple.fr`; await prisma.user.create({ data: { email, role, firstName: key, passwordHash: await hash(PASSWORD) } });
    A[key] = request.agent(app.getHttpServer()); await A[key].post("/api/auth/login").set(ORIGIN).send({ email, password: PASSWORD }).expect(200);
  }
  beforeAll(async () => {
    app = await createApp(); await app.init(); prisma = app.get(PrismaService); await clean();
    for (const [k, r] of [["coach", Role.COACH], ["president", Role.PRESIDENT], ["bureau", Role.BUREAU], ["entraineur", Role.TRAINER], ["adulte", Role.ADULT], ["parent", Role.GUARDIAN]] as [string, Role][]) await login(k, r);
  });
  afterAll(async () => { await clean(); await app.close(); });

  const member = (over: Record<string, unknown> = {}) => ({ firstName: "Zoé", lastName: "Test", birthDate: "2018-05-04", classe: "cp", sex: "F", isNew: true, formulaId: "ecole1", variantId: "v1", slots: ["mer"], ...over });
  const body = (members: unknown[], over: Record<string, unknown> = {}) => ({ data: { contact: { firstName: "Parent", lastName: "Test", email: "parent@exemple.fr", phone: "06 12 34 56 78", address: "1 rue du Club", postalCode: "78550", city: "Houdan" }, members, consent: { rules: true, policy: true }, ...over } });

  it("le calcul des remises : la formule la plus chère paie plein tarif, puis 15 % (2e et 3e), puis 25 % (4e et suivantes)", () => {
    const cfg = { ...DEFAULT_CONFIG, formulas: DEFAULT_CONFIG.formulas.map((f) => ({ ...f, variants: f.variants.map((v) => ({ ...v, price: f.id === "adulte" ? 300 : f.id === "ecole1" ? 200 : 100 })) })) };
    const l = priceLines(cfg, [{ formulaId: "ecole1", variantId: "v1" }, { formulaId: "adulte", variantId: "v1" }, { formulaId: "loisir", variantId: "v1" }, { formulaId: "baby", variantId: "v1" }]);
    expect(l.map((x) => x.percent)).toEqual([15, 0, 15, 25]);
    expect(l.map((x) => x.final)).toEqual([170, 300, 85, 75]);
    // exemple du club : 600 + 350 + 420 + 210 → 600 plein tarif, 420 et 350 à −15 %, 210 à −25 %
    const c2 = { ...DEFAULT_CONFIG };
    const ex = priceLines(c2, [{ formulaId: "adulte", variantId: "v1" }, { formulaId: "ecole2", variantId: "v1" }, { formulaId: "ecole2", variantId: "v2" }, { formulaId: "baby", variantId: "v1" }]);
    expect(ex.map((x) => x.base)).toEqual([600, 350, 420, 210]); expect(ex.map((x) => x.percent)).toEqual([0, 15, 15, 25]);
    expect(totalOf(ex)).toBe(600 + 297.5 + 357 + 157.5);
  });

  it("fermé par défaut : refus tant que le coach n'a pas ouvert les inscriptions", async () => {
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member()])).expect(403);
    expect((await http().get("/api/inscriptions/config").set(ORIGIN).expect(200)).body.formulas.length).toBeGreaterThan(4);
  });

  it("le coach règle les prix et ouvre ; une famille s'inscrit, le prix est recalculé par le serveur", async () => {
    const cfg = (await A.coach.get("/api/inscriptions/admin").set(ORIGIN).expect(200)).body.config;
    cfg.open = true; cfg.formulas.forEach((f: any) => f.variants.forEach((v: any) => { v.price = 100; }));
    cfg.questions = [{ id: "taille", label: "Taille du vêtement", required: true }];
    await A.coach.put("/api/inscriptions/admin/config").set(ORIGIN).send({ data: cfg }).expect(200);
    const ok = await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ answers: { taille: "10 ans" } }), member({ firstName: "Léo", answers: { taille: "12 ans" }, price: 1 })])).expect(201);
    expect(ok.body.total).toBe(185); expect(ok.body.lines.map((l: any) => l.final)).toEqual([100, 85]);
    expect(await prisma.registration.count()).toBe(1);
  });

  it("les erreurs sont refusées : question obligatoire, nombre de créneaux, créneau inconnu, e-mail, cases à cocher", async () => {
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member()])).expect(400); // question obligatoire
    const a = { answers: { taille: "8 ans" } };
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, slots: [] })])).expect(400);
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, slots: ["lundi-faux"] })])).expect(400);
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "nexistepas" })])).expect(400);
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, birthDate: "2999-01-01" })])).expect(400);
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member(a)], { contact: { firstName: "P", lastName: "T", email: "pas-un-mail", phone: "0612345678" } })).expect(400);
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member(a)], { consent: { rules: true, policy: false } })).expect(400);
    await http().post("/api/inscriptions").set(ORIGIN).send(body([])).expect(400);
    expect(await prisma.registration.count()).toBe(1);
  });

  it("seules les formules ouvertes au profil sont acceptées (âge, classe), et l'adresse est obligatoire", async () => {
    const a = { answers: { taille: "8 ans" } };
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "baby", slots: ["mer"], birthDate: "2010-01-01" })])).expect(400); // baby tennis pour un enfant de 15 ans
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "etu", variantId: "v1", slots: [], birthDate: "2000-01-01", classe: "adulte" })])).expect(400); // cotisation étudiant sans être étudiant
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "adulte", variantId: "v1", slots: ["d1a"], birthDate: "2000-01-01", classe: "etu" })])).expect(400); // un étudiant n'a pas le tarif adulte
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "adulte", slots: ["d1a"], birthDate: "2014-01-01", classe: "cm2" })])).expect(400); // cours adultes pour un enfant
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "ecole1", slots: ["mer"], birthDate: "2016-05-04", classe: "term" })])).expect(400); // école GS-CP pour un terminale
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "ecole2", slots: ["mer"], birthDate: "2018-05-04", classe: "cp" })])).expect(400); // CE1-CM2 pour un CP
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "baby", slots: ["mer"], birthDate: "2023-05-04", classe: "ms" })])).expect(201).then((r) => prisma.registration.deleteMany({ where: { id: r.body.id } })); // baby tennis pour une moyenne section
    // centre de compétition : 2 ou 3 jours d'entraînement à cocher (comme le nombre d'heures choisi)
    const cp = { ...a, formulaId: "compet3", birthDate: "2012-05-04", classe: "5e" };
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...cp, variantId: "v2", slots: ["j1", "j2"] })])).expect(400); // 3 h 30 = 3 jours
    const c3 = await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...cp, variantId: "v2", slots: ["j1", "j2", "j4"] })])).expect(201);
    await prisma.registration.deleteMany({ where: { id: c3.body.id } });
    const stu = await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "adulte-etu", variantId: "v1", slots: ["d1a"], birthDate: "2000-01-01", classe: "etu" })])).expect(201); // tarif étudiant
    await prisma.registration.deleteMany({ where: { id: stu.body.id } });
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member(a)], { contact: { firstName: "P", lastName: "T", email: "p@exemple.fr", phone: "0612345678" } })).expect(400); // pas d'adresse
    const ok = await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, formulaId: "etu", variantId: "v1", slots: [], birthDate: "2005-01-01", classe: "etu" }), member({ ...a, formulaId: "jeune", variantId: "v1", slots: [], birthDate: "2012-01-01", classe: "5e" })])).expect(201);
    expect(ok.body.lines).toHaveLength(2);
    await prisma.registration.deleteMany({ where: { id: ok.body.id } });
    // catégories sportives : année 2027 - année de naissance (11 ans de moins -> 11/12 ans, 9 ans de moins -> 8/10 ans)
    const cfg = (await A.coach.get("/api/inscriptions/admin").set(ORIGIN).expect(200)).body.config; const Y = cfg.refYear;
    cfg.formulas.find((f: any) => f.id === "ecole1").cats = ["8-10"];
    await A.coach.put("/api/inscriptions/admin/config").set(ORIGIN).send({ data: cfg }).expect(200);
    await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, birthDate: `${Y - 11}-05-04` })])).expect(400); // 11/12 ans refusé
    const ok2 = await http().post("/api/inscriptions").set(ORIGIN).send(body([member({ ...a, birthDate: `${Y - 9}-05-04` })])).expect(201); // 8/10 ans accepté
    const row = await prisma.registration.findUnique({ where: { id: ok2.body.id } }); expect((row!.data as any).members[0].cat).toBe("8-10");
    await prisma.registration.deleteMany({ where: { id: ok2.body.id } });
  });

  it("seul le coach lit et gère les inscriptions", async () => {
    const list = (await A.coach.get("/api/inscriptions/admin").set(ORIGIN).expect(200)).body.registrations;
    expect(list).toHaveLength(1); const id = list[0].id;
    await A.coach.patch(`/api/inscriptions/admin/${id}`).set(ORIGIN).send({ status: "PLACED", note: "Placé le mercredi" }).expect(200);
    // le coach corrige un dossier : les prix sont recalculés (formule changée)
    const cur = list[0].data; const fix = { contact: { ...cur.contact, city: "Bazainville" }, members: [{ ...cur.members[0], formulaId: "ecole2", variantId: "v2", slots: ["mer", "sam"] }] };
    const done = await A.coach.put(`/api/inscriptions/admin/${id}/data`).set(ORIGIN).send({ data: fix }).expect(200);
    expect(done.body.total).toBe(100);
    expect((await prisma.registration.findUnique({ where: { id } }) as any).data.contact.city).toBe("Bazainville");
    for (const k of ["president", "bureau", "entraineur", "adulte", "parent"]) {
      await A[k].get("/api/inscriptions/admin").set(ORIGIN).expect(403);
      await A[k].put("/api/inscriptions/admin/config").set(ORIGIN).send({ data: {} }).expect(403);
      await A[k].put(`/api/inscriptions/admin/${id}/data`).set(ORIGIN).send({ data: {} }).expect(403);
      await A[k].patch(`/api/inscriptions/admin/${id}`).set(ORIGIN).send({ status: "NEW" }).expect(403);
      await A[k].delete(`/api/inscriptions/admin/${id}`).set(ORIGIN).expect(403);
    }
    await http().get("/api/inscriptions/admin").set(ORIGIN).expect(401);
    await A.coach.delete(`/api/inscriptions/admin/${id}`).set(ORIGIN).expect(200);
  });

  it("une ancienne configuration (premières formules, sans rubriques) est remplacée par les formules du club", async () => {
    const cfg = (await A.coach.get("/api/inscriptions/admin").set(ORIGIN).expect(200)).body.config;
    cfg.formulas = [{ id: "baby", name: "Baby tennis · 2 à 4 ans", ageMin: 2, ageMax: 4, variants: [{ id: "v1", label: "1 séance", price: 0, count: 1 }], slots: [{ id: "mer", label: "Mercredi" }] }];
    await A.coach.put("/api/inscriptions/admin/config").set(ORIGIN).send({ data: cfg }).expect(200);
    const pub = (await http().get("/api/inscriptions/config").set(ORIGIN).expect(200)).body;
    expect(pub.formulas.length).toBeGreaterThan(8); expect(pub.formulas.find((f: any) => f.id === "baby").classes).toEqual(["ps", "ms"]);
  });
});
