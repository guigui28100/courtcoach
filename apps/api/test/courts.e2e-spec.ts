import { INestApplication } from "@nestjs/common";
import { hash } from "@node-rs/argon2";
import request from "supertest";
import { Role } from "@prisma/client";
import { createApp } from "../src/app.factory";
import { PrismaService } from "../src/prisma/prisma.service";
import { addDays, nowParis, weekdayOf } from "../src/profs/planning";

process.env.NODE_ENV = "test";
process.env.WEB_ORIGIN = "http://localhost:5173";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-test-secret-test-secret-123456";
const ORIGIN = { Origin: "http://localhost:5173" };
const PASSWORD = "un-mot-de-passe-solide-1";

describe("Réservation des terrains : règles, blocages liés aux plannings du club, droits", () => {
  let app: INestApplication; let prisma: PrismaService; const A: Record<string, ReturnType<typeof request.agent>> = {}; const ID: Record<string, string> = {};
  const agent = () => request.agent(app.getHttpServer());
  const tomorrow = addDays(nowParis().date, 1);
  const plan = (k: string, date = tomorrow) => A[k].get(`/api/courts/plan?date=${date}`).set(ORIGIN);
  const cell = async (court: number, start: number, k = "coach", date = tomorrow) => (await plan(k, date).expect(200)).body.cells[court - 1].find((c: { start: number }) => c.start === start);
  const book = (k: string, body: object) => A[k].post("/api/courts/bookings").set(ORIGIN).send({ court: 1, date: tomorrow, start: 10 * 60, ...body });
  async function clean() {
    await prisma.courtBooking.deleteMany(); await prisma.auditLog.deleteMany(); await prisma.refreshToken.deleteMany(); await prisma.clubEvent.deleteMany(); await prisma.clubSetting.deleteMany();
    await prisma.lessonRequest.deleteMany(); await prisma.user.deleteMany();
  }
  async function login(key: string, role: Role, extra: object = {}) {
    const email = `${key}@exemple.fr`; const u = await prisma.user.create({ data: { email, role, firstName: key, lastName: "Nom", passwordHash: await hash(PASSWORD), ...extra } }); ID[key] = u.id;
    A[key] = agent(); await A[key].post("/api/auth/login").set(ORIGIN).send({ email, password: PASSWORD }).expect(200);
  }

  beforeAll(async () => {
    app = await createApp(); await app.init(); prisma = app.get(PrismaService); await clean();
    for (const [k, r] of [["coach", Role.COACH], ["entraineur", Role.TRAINER], ["entraineur2", Role.TRAINER], ["bureau", Role.BUREAU], ["parent", Role.GUARDIAN], ["sansacces", Role.ADULT]] as [string, Role][]) await login(k, r);
    await login("julie", Role.ADULT, { courtAccess: true }); await login("paul", Role.ADULT, { courtAccess: true });
    // les cours habituels ont lieu même pendant les vacances : le test ne dépend pas de la date du jour
    await A.coach.put("/api/courts/settings").set(ORIGIN).send({ lessonCourts: [3], coursesInHolidays: true }).expect(200);
  });
  afterAll(async () => { await clean(); await app.close(); });

  it("un adulte sans accès ne voit ni ne réserve rien ; le coach donne l'accès", async () => {
    await A.sansacces.get("/api/courts/plan").set(ORIGIN).expect(403);
    await A.sansacces.get("/api/courts/partners").set(ORIGIN).expect(403);
    await book("sansacces", { partnerId: ID.paul }).expect(403);
    const members = (await A.coach.get("/api/courts/members").set(ORIGIN).expect(200)).body;
    expect(members.find((m: { id: string }) => m.id === ID.sansacces)).toMatchObject({ access: false, email: "sansacces@exemple.fr" });
    await A.coach.put(`/api/courts/members/${ID.sansacces}`).set(ORIGIN).send({ access: true }).expect(200);
    await A.sansacces.get("/api/courts/plan").set(ORIGIN).expect(200);
    await A.coach.put(`/api/courts/members/${ID.sansacces}`).set(ORIGIN).send({ access: false }).expect(200);
    await A.sansacces.get("/api/courts/plan").set(ORIGIN).expect(403);
  });

  it("droits : les familles et le non-connecté sont refusés ; entraîneur et bureau voient sans réserver ; un adulte ne gère pas les accès", async () => {
    await request(app.getHttpServer()).get("/api/courts/plan").expect(401);
    await A.parent.get("/api/courts/plan").set(ORIGIN).expect(403);
    for (const k of ["entraineur", "bureau"]) { await plan(k).expect(200); await book(k, { partnerId: ID.paul }).expect(403); }
    for (const k of ["julie", "entraineur", "bureau", "parent"]) { await A[k].get("/api/courts/members").set(ORIGIN).expect(403); await A[k].put(`/api/courts/members/${ID.paul}`).set(ORIGIN).send({ access: true }).expect(403); await A[k].get("/api/courts/guests").set(ORIGIN).expect(403); }
    await A.julie.put("/api/courts/settings").set(ORIGIN).send({ lessonCourts: [1], coursesInHolidays: false }).expect(403);
  });

  it("réservation avec un autre adhérent : les deux noms s'affichent, un seul terrain à la fois, jamais deux fois le même terrain", async () => {
    const r = await book("julie", { partnerId: ID.paul }).expect(201);
    expect(r.body).toMatchObject({ court: 1, date: tomorrow, start: 600, end: 660, guestFee: 0 });
    const c = await cell(1, 600, "paul");
    expect(c).toMatchObject({ state: "booked", mine: true }); expect(c.who).toEqual(["julie Nom", "paul Nom"]);
    expect((await cell(1, 600, "sansacces", tomorrow).catch(() => null))).toBeNull(); // sans accès : 403
    // celle qui a réservé n'a pas le droit d'en faire une deuxième tant que la première n'est pas terminée
    await book("julie", { court: 2, start: 11 * 60, partnerId: ID.paul }).expect(409);
    // personne d'autre ne prend le même terrain au même moment
    await login("marc", Role.ADULT, { courtAccess: true });
    await book("marc", { partnerId: ID.paul }).expect(409);
    // le partenaire ne joue pas sur deux terrains à la même heure
    await book("marc", { court: 2, partnerId: ID.paul }).expect(409);
    // l'annulation libère le créneau : seule la personne qui a réservé (ou le coach) peut annuler
    await A.paul.delete(`/api/courts/bookings/${r.body.id}`).set(ORIGIN).expect(404);
    await A.julie.delete(`/api/courts/bookings/${r.body.id}`).set(ORIGIN).expect(200);
    expect((await cell(1, 600)).state).toBe("free");
    await book("julie", { court: 2, start: 11 * 60, partnerId: ID.paul }).expect(201);
  });

  it("jamais plus de 4 jours à l'avance, jamais dans le passé, jamais hors des horaires", async () => {
    const t = nowParis().date;
    await book("paul", { date: addDays(t, 5), partnerId: ID.julie }).expect(400);
    await book("paul", { date: addDays(t, -1), partnerId: ID.julie }).expect(400);
    await book("paul", { start: 8 * 60, partnerId: ID.julie }).expect(400);
    await book("paul", { start: 21 * 60 + 30, partnerId: ID.julie }).expect(400);
    await plan("paul", addDays(t, 5)).expect(400);
    await plan("coach", addDays(t, 9)).expect(200); // le coach voit plus loin
  });

  it("il faut exactement un partenaire : un adhérent autorisé, ou un joueur extérieur (10 €)", async () => {
    await book("paul", { court: 4 }).expect(400);
    await book("paul", { court: 4, partnerId: ID.julie, guestName: "Léa" }).expect(400);
    await book("paul", { court: 4, partnerId: ID.paul }).expect(400);
    await book("paul", { court: 4, partnerId: ID.sansacces }).expect(400); // pas autorisé
    await book("paul", { court: 4, partnerId: "n-importe-quoi" }).expect(400);
    const r = await book("paul", { court: 4, guestName: "Léa" }).expect(201);
    expect(r.body.guestFee).toBe(10);
    expect((await cell(4, 600, "julie")).who).toEqual(["paul Nom", "Léa (extérieur)"]);
    const g = (await A.coach.get("/api/courts/guests").set(ORIGIN).expect(200)).body;
    expect(g[0]).toMatchObject({ guestName: "Léa", fee: 10, paid: false, booker: "paul Nom" });
    await A.coach.put(`/api/courts/bookings/${r.body.id}/paid`).set(ORIGIN).send({ paid: true }).expect(200);
    expect((await A.coach.get("/api/courts/guests").set(ORIGIN)).body[0].paid).toBe(true);
    await A.julie.get("/api/courts/guests").set(ORIGIN).expect(403);
    await A.coach.delete(`/api/courts/bookings/${r.body.id}`).set(ORIGIN).expect(200); // le coach peut annuler n'importe quelle réservation
  });

  it("un cours du planning des profs avec ses terrains bloque ces terrains, et un même terrain ne se donne pas à deux profs en même temps", async () => {
    const wd = weekdayOf(tomorrow);
    const course = { weekday: wd, start: "14:00", end: "15:30", label: "Cours adultes", kind: "ADULTES", courts: [1, 2] };
    await A.coach.put(`/api/club/schedule/${ID.entraineur}`).set(ORIGIN).send({ items: [course] }).expect(200);
    const c = await cell(1, 14 * 60, "julie");
    expect(c).toMatchObject({ state: "blocked", kind: "COURS" }); expect(c.reason).toContain("Cours adultes (entraineur)");
    expect((await cell(2, 15 * 60, "julie")).state).toBe("blocked"); // 15 h – 16 h touche la fin du cours (15 h 30)
    expect((await cell(2, 16 * 60, "julie")).state).toBe("free");
    expect((await cell(3, 14 * 60, "julie")).state).toBe("free");
    await book("julie", { court: 1, start: 14 * 60, partnerId: ID.paul }).expect(409);
    // un autre prof, même terrain, même moment : refusé en disant qui occupe le terrain
    const clash = { ...course, kind: "ECOLE", label: "École de tennis", start: "15:00", end: "16:00", courts: [2] };
    const r = await A.coach.put(`/api/club/schedule/${ID.entraineur2}`).set(ORIGIN).send({ items: [clash] }).expect(400);
    expect(r.body.message).toContain("court 2");
    // un autre terrain ou un autre horaire passe ; les nouveaux types de cours sont acceptés
    await A.coach.put(`/api/club/schedule/${ID.entraineur2}`).set(ORIGIN).send({ items: [{ ...clash, courts: [3], kind: "BABY", label: "Baby tennis" }, { weekday: wd, start: "17:00", end: "18:00", kind: "MINI", label: "Mini tennis", courts: [4] }, { weekday: wd, start: "18:00", end: "19:30", kind: "EQUIPES", label: "Entraînement équipes", courts: [1, 2] }] }).expect(200);
    expect((await cell(4, 17 * 60, "julie")).reason).toContain("Mini tennis");
    // un cours sans terrain choisi ne bloque rien (ancien cours : à compléter)
    await A.coach.put(`/api/club/schedule/${ID.entraineur}`).set(ORIGIN).send({ items: [{ ...course, courts: undefined }] }).expect(200);
    expect((await cell(1, 14 * 60, "julie")).state).toBe("free");
    // la vue d'ensemble liste les cours de tous les profs, lisible par le bureau et les entraîneurs
    const all = (await A.bureau.get("/api/club/schedules").set(ORIGIN).expect(200)).body;
    expect(all.find((u: { id: string }) => u.id === ID.entraineur2).items).toHaveLength(3);
    await A.parent.get("/api/club/schedules").set(ORIGIN).expect(403);
    await A.julie.get("/api/club/schedules").set(ORIGIN).expect(403);
  });

  it("pas de cours habituels pendant les vacances scolaires (sauf si le coach le décide) ni après « fin des cours »", async () => {
    const wd = weekdayOf("2027-02-17"); // mercredi 17 février 2027 : vacances scolaires (zone C) selon les dates connues
    const item = { weekday: wd, start: "10:00", end: "11:30", label: "Cours adultes", kind: "ADULTES", courts: [1] };
    await A.coach.put(`/api/club/schedule/${ID.entraineur}`).set(ORIGIN).send({ items: [item] }).expect(200);
    const date = "2027-02-17";
    const blocks = async () => (await A.coach.get(`/api/courts/plan?date=${date}`).set(ORIGIN).expect(200)).body.cells[0].find((c: { start: number }) => c.start === 10 * 60);
    expect((await blocks()).state).toBe("blocked"); // réglage « cours pendant les vacances » activé plus haut
    await A.coach.put("/api/courts/settings").set(ORIGIN).send({ lessonCourts: [3], coursesInHolidays: false }).expect(200);
    const { offDay } = await import("../src/profs/holidays");
    expect((await blocks()).state).toBe(offDay(date) ? "free" : "blocked");
    // « fin des cours » placée au planning du club : les cours ne bloquent plus après cette date
    await prisma.clubEvent.create({ data: { kind: "FIN_COURS", startDate: "2027-02-10", endDate: "2027-02-10", bands: [], courts: [], teams: [], who: [] } });
    await A.coach.put("/api/courts/settings").set(ORIGIN).send({ lessonCourts: [3], coursesInHolidays: true }).expect(200);
    expect((await blocks()).state).toBe("free");
    await prisma.clubEvent.create({ data: { kind: "DEBUT_COURS", startDate: "2027-02-15", endDate: "2027-02-15", bands: [], courts: [], teams: [], who: [] } });
    expect((await blocks()).state).toBe("blocked");
    await prisma.clubEvent.deleteMany();
  });

  it("un événement du planning du club bloque ses terrains à ses moments ; prévisionnel et bulle montée ne bloquent rien", async () => {
    await prisma.clubEvent.create({ data: { kind: "TOURNOI", title: "TMC messieurs", startDate: tomorrow, endDate: tomorrow, bands: ["MATIN"], courts: [1, 2], teams: [], who: [] } });
    await prisma.clubEvent.create({ data: { kind: "STAGE_ENFANTS", startDate: tomorrow, endDate: tomorrow, bands: ["SOIR"], courts: [3], teams: [], who: [], tentative: true } });
    await prisma.clubEvent.create({ data: { kind: "BULLE", startDate: addDays(tomorrow, -30), endDate: addDays(tomorrow, 30), bands: [], courts: [1, 2, 3, 4], teams: [], who: [] } });
    const c = await cell(2, 10 * 60, "julie");
    expect(c).toMatchObject({ state: "blocked", reason: "TMC messieurs", kind: "EVENEMENT" });
    expect((await cell(2, 12 * 60, "julie")).state).toBe("free"); // l'après-midi est libre
    expect((await cell(3, 19 * 60, "julie")).state).toBe("free"); // événement prévisionnel
    await book("paul", { court: 2, start: 11 * 60, partnerId: ID.julie }).expect(409);
    await prisma.clubEvent.create({ data: { kind: "TERRE_BATTUE", startDate: tomorrow, endDate: tomorrow, bands: [], courts: [4], teams: [], who: [], skipDays: [tomorrow] } });
    expect((await cell(4, 9 * 60, "julie")).state).toBe("free"); // jour sans l'événement
    await prisma.clubEvent.deleteMany();
  });

  it("un cours particulier occupe un des terrains prévus pour eux", async () => {
    await prisma.lessonRequest.create({ data: { memberId: ID.paul, type: "individuel", objective: "service", finalSlot: { date: tomorrow, time: "16:00" }, status: "ACCEPTED" } });
    const c = await cell(3, 16 * 60, "julie");
    expect(c).toMatchObject({ state: "blocked", reason: "Cours particulier", kind: "PARTICULIER" });
    expect((await cell(4, 16 * 60, "julie")).state).toBe("free");
    await prisma.lessonRequest.deleteMany();
  });

  it("annuler un accès supprime les réservations à venir de la personne", async () => {
    const r = await book("marc", { court: 3, start: 18 * 60, guestName: "Sam" }).expect(201);
    expect(r.body.id).toBeTruthy();
    await A.coach.put(`/api/courts/members/${ID.marc}`).set(ORIGIN).send({ access: false }).expect(200);
    expect(await prisma.courtBooking.count({ where: { bookerId: ID.marc } })).toBe(0);
  });
});
