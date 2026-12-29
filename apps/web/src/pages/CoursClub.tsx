import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api";
import { addDays, longDate } from "../components/CourtGrid";
import { Page, PageHead } from "../components/ui";
import { ClubEvent, colorOf, kindOf as evKind, titleOf } from "../clubPlan";
import { todayIso } from "../types";
import { COURSE_KINDS, courtsText, CourseKind, DAY_END, DAY_START, hm, hmFull, STEP, toMin } from "../weekPlan";

interface Item { weekday: number; start: string; end: string; label?: string; kind?: string; courts?: number[] }
interface Staff { id: string; firstName: string; lastName: string; role: string; items: Item[] }
interface Course { key: string; prof: string; kind?: CourseKind; label: string; start: number; end: number; courts: number[]; lane: number; lanes: number }
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const BANDS: Record<string, [number, number]> = { MATIN: [DAY_START, 12 * 60], APRES_MIDI: [12 * 60, 18 * 60], SOIR: [18 * 60, DAY_END] };
const ROW = 22;
const ROWS = (DAY_END - DAY_START) / STEP;
const px = (m: number) => (m / STEP) * ROW;
const mondayOf = (d: string) => addDays(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
const kindInfo = (k?: string) => COURSE_KINDS.find((x) => x.k === k);
const evRanges = (e: ClubEvent): [number, number][] => (e.bands.length ? e.bands.map((b) => BANDS[b]).filter(Boolean) : [[DAY_START, DAY_END]]);

// Tous les cours de tous les profs dans une même semaine, avec les événements du planning du club par-dessus : ce qui est placé ailleurs apparaît ici tout seul
export default function CoursClubPage() {
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [err, setErr] = useState("");
  const [monday, setMonday] = useState(() => mondayOf(todayIso()));
  const [kinds, setKinds] = useState<string[]>(COURSE_KINDS.map((k) => k.k));
  const [prof, setProf] = useState("");
  const [court, setCourt] = useState(0);
  useEffect(() => {
    get<Staff[]>("/club/schedules").then(setStaff).catch((e) => setErr((e as Error).message));
    get<{ events: ClubEvent[] }>("/club/plan").then((p) => setEvents(p.events)).catch(() => setEvents([]));
  }, []);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  const days = useMemo(() => dates.map((date, wd) => {
    const list: Course[] = [];
    for (const u of staff ?? []) {
      if (prof && u.id !== prof) continue;
      u.items.forEach((i, n) => {
        if (i.weekday !== wd) return;
        const k = i.kind as CourseKind | undefined;
        if (k && !kinds.includes(k)) return;
        if (court && !(i.courts ?? []).includes(court)) return;
        list.push({ key: `${u.id}-${n}`, prof: u.firstName || "Prof", kind: k, label: i.label || kindInfo(k)?.label || "Cours", start: toMin(i.start), end: toMin(i.end), courts: i.courts ?? [], lane: 0, lanes: 1 });
      });
    }
    list.sort((a, b) => a.start - b.start || a.end - b.end);
    // côte à côte quand deux cours ont lieu en même temps (chez deux profs)
    let cluster: Course[] = [], end = -1;
    const flush = () => { const n = Math.max(1, ...cluster.map((c) => c.lane + 1)); cluster.forEach((c) => (c.lanes = n)); cluster = []; };
    for (const c of list) {
      if (c.start >= end && cluster.length) flush();
      const used = new Set(cluster.filter((x) => x.end > c.start).map((x) => x.lane));
      let l = 0; while (used.has(l)) l++;
      c.lane = l; cluster.push(c); end = cluster.length === 1 ? c.end : Math.max(end, c.end);
    }
    flush();
    const evs = events.filter((e) => e.kind !== "BULLE" && !e.tentative && e.startDate <= date && e.endDate >= date && !(e.skipDays ?? []).includes(date) && (!court || !e.courts.length || e.courts.includes(court)));
    return { date, courses: list, evs };
  }), [staff, events, monday, kinds, prof, court]); // eslint-disable-line react-hooks/exhaustive-deps

  // Conflits : un cours et un événement du club sur le même terrain au même moment
  const conflicts = useMemo(() => {
    const out: string[] = [];
    days.forEach((d, wd) => d.courses.forEach((c) => d.evs.filter((e) => e.courts.length).forEach((e) => {
      const shared = c.courts.filter((x) => e.courts.includes(x));
      if (shared.length && evRanges(e).some(([s, en]) => c.start < en && c.end > s)) out.push(`${DAYS[wd]} ${hm(c.start)} : « ${c.label} » (${c.prof}) sur le court ${shared[0]} tombe pendant « ${titleOf(e)} ».`);
    })));
    return out;
  }, [days]);
  const noCourt = (staff ?? []).reduce((t, u) => t + u.items.filter((i) => i.kind && !(i.courts ?? []).length).length, 0);
  const labels = Array.from({ length: ROWS }, (_, i) => DAY_START + i * STEP);
  const weekEvents = events.filter((e) => e.kind !== "BULLE" && !e.tentative && e.startDate <= dates[6] && e.endDate >= dates[0]);

  return (
    <>
      <PageHead eyebrow="Club" title="Planning des cours du club" icon="" />
      <Page>
        <section className="grid gap-3">
          <p className="m-0 text-sm text-muted">Tous les cours de tous les profs : adultes, école de tennis, compétition jeunes, équipes, baby tennis, mini tennis. Les <b>événements du planning du club</b> (tournois, stages, maintenance…) s'affichent par-dessus, en hachuré, sur leurs terrains et leurs moments. Pour placer ou changer les cours d'un prof : <Link to="/coach/planning-profs">Planning des profs</Link>. Pour les événements : <Link to="/coach/club">Planning du club</Link>.</p>
          {err && <p role="alert" className="m-0 font-semibold text-bad">{err}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" aria-label="Semaine précédente" onClick={() => setMonday((m) => addDays(m, -7))}>‹</button>
            <b className="min-w-[12rem] text-center text-sm">Semaine du {longDate(dates[0]).split(" ").slice(1).join(" ")} au {longDate(dates[6]).split(" ").slice(1).join(" ")}</b>
            <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" aria-label="Semaine suivante" onClick={() => setMonday((m) => addDays(m, 7))}>›</button>
            <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" onClick={() => setMonday(mondayOf(todayIso()))}>Cette semaine</button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Types de cours affichés">
              {COURSE_KINDS.map((t) => { const on = kinds.includes(t.k); return <button key={t.k} type="button" aria-pressed={on} onClick={() => setKinds((k) => (on ? k.filter((x) => x !== t.k) : [...k, t.k]))} className="rounded border-2 px-2.5 py-1 text-sm font-semibold" style={on ? { background: t.bg, borderColor: t.bg, color: "#fff" } : { background: "#fff", borderColor: "#d8cfbb", color: "#6b6455" }}>{t.label}</button>; })}
            </div>
            <label className="grid gap-1 text-xs font-semibold">Prof<select value={prof} onChange={(e) => setProf(e.target.value)} className="w-auto"><option value="">Tous les profs</option>{(staff ?? []).map((u) => <option key={u.id} value={u.id}>{u.firstName || "Entraîneur"}</option>)}</select></label>
            <label className="grid gap-1 text-xs font-semibold">Terrain<select value={court} onChange={(e) => setCourt(Number(e.target.value))} className="w-auto"><option value={0}>Tous les terrains</option>{[1, 2, 3, 4].map((c) => <option key={c} value={c}>Court {c} ({c <= 2 ? "terre battue" : "dur"})</option>)}</select></label>
          </div>
          {noCourt > 0 && <p role="status" className="m-0 text-sm font-semibold text-[#8a6200]">⚠ {noCourt} cours n'ont pas de terrain choisi : ils ne bloquent rien dans la réservation. Ouvre le Planning des profs et touche le cours pour choisir ses terrains.</p>}
          {conflicts.length > 0 && <div role="alert" className="rounded border-2 border-bad bg-[#fdf0ee] p-3 text-sm font-semibold text-bad"><b>À régler cette semaine :</b><ul className="m-0 mt-1 list-disc pl-5">{conflicts.map((c) => <li key={c}>{c}</li>)}</ul></div>}
          {!staff ? <p className="text-muted" role="status">Chargement…</p> : (
            <div className="overflow-x-auto">
              <div className="min-w-[760px]" style={{ display: "grid", gridTemplateColumns: "3.6rem repeat(7, minmax(0, 1fr))", columnGap: 4 }}>
                <div />
                {days.map((d, i) => <div key={d.date} className="rounded bg-ink px-1 py-1.5 text-center text-sm font-semibold leading-tight text-white">{DAYS[i]}<small className="block font-normal opacity-80">{Number(d.date.slice(8, 10))}/{d.date.slice(5, 7)}</small></div>)}
                <div />
                {days.map((d) => <div key={d.date} className="grid min-h-6 content-start gap-0.5">{d.evs.map((e) => <span key={e.id} title={`${titleOf(e)}${e.courts.length ? ` · ${courtsText(e.courts)}` : ""}`} className="truncate rounded px-1 py-0.5 text-[11px] font-semibold leading-tight text-white" style={{ background: colorOf(e) }}>{evKind(e.kind).icon} {titleOf(e)}</span>)}</div>)}
                <div className="relative select-none" style={{ height: ROWS * ROW }} aria-hidden="true">{labels.map((m, i) => (m % 60 ? null : <span key={m} className="absolute right-1 text-[11px] font-semibold leading-none text-ink" style={{ top: i * ROW - 5 }}>{hmFull(m)}</span>))}</div>
                {days.map((d, wd) => (
                  <div key={d.date} role="group" aria-label={DAYS[wd]} className="relative overflow-hidden rounded border border-line bg-white" style={{ height: ROWS * ROW, backgroundImage: `repeating-linear-gradient(to bottom, #d8cfbb 0, #d8cfbb 1px, transparent 1px, transparent ${ROW * 2}px)` }}>
                    {d.evs.filter((e) => e.courts.length).flatMap((e) => evRanges(e).map(([s, en], k) => (
                      <div key={e.id + k} aria-hidden="true" title={`${titleOf(e)} · ${courtsText(e.courts)}`} className="pointer-events-none absolute inset-x-0 z-0 overflow-hidden px-1 text-[10px] font-semibold leading-tight"
                        style={{ top: px(s - DAY_START), height: px(en - s), color: colorOf(e), backgroundImage: `repeating-linear-gradient(135deg, ${colorOf(e)}33 0 5px, transparent 5px 10px)`, borderTop: `2px solid ${colorOf(e)}` }}>{titleOf(e)} · C{e.courts.join("-")}</div>)))}
                    {d.courses.map((c) => (
                      <div key={c.key} title={`${c.label} · ${c.prof} · ${hm(c.start)} – ${hm(c.end)}${c.courts.length ? ` · ${courtsText(c.courts)}` : " · terrains à choisir"}`} aria-label={`${c.label}, ${c.prof}, ${DAYS[wd]}, de ${hm(c.start)} à ${hm(c.end)}, ${c.courts.length ? courtsText(c.courts) : "terrains à choisir"}`}
                        className="absolute z-10 overflow-hidden rounded px-1 py-0.5 text-[11px] font-semibold leading-tight text-white shadow"
                        style={{ top: px(c.start - DAY_START), height: px(c.end - c.start) - 2, left: `calc(${(c.lane / c.lanes) * 100}% + 1px)`, width: `calc(${100 / c.lanes}% - 2px)`, background: kindInfo(c.kind)?.bg ?? "#6b6455" }}>
                        <span className="block truncate">{c.label}</span><span className="block truncate font-normal">{c.prof} · {hm(c.start)}</span><span className="block truncate font-normal">{c.courts.length ? `C${c.courts.join("-")}` : "⚠ terrain ?"}</span>
                      </div>))}
                  </div>
                ))}
              </div>
            </div>
          )}
          <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{COURSE_KINDS.map((t) => <span key={t.k}><i className="mr-1 inline-block size-3 rounded-sm align-[-2px]" style={{ background: t.bg }} />{t.label}</span>)}<span><i className="mr-1 inline-block size-3 rounded-sm border border-line align-[-2px]" style={{ backgroundImage: "repeating-linear-gradient(135deg, #b9b3a6 0 2px, #fff 2px 4px)" }} />Événement du club</span></p>
          <p className="m-0 text-xs text-muted">Les cours habituels se répètent chaque semaine. Pendant les vacances scolaires et les jours fériés, ils ne bloquent pas les terrains tant que le coach n'a pas décidé du contraire (Terrains › Réglages).</p>
          {weekEvents.length > 0 && (
            <div className="rounded border-2 border-line bg-white p-3"><h3 className="m-0 mb-1 text-base">Événements du club cette semaine</h3>
              <ul className="m-0 grid list-none gap-1 p-0 text-sm">{weekEvents.map((e) => <li key={e.id}><b style={{ color: colorOf(e) }}>{evKind(e.kind).icon} {titleOf(e)}</b> · {e.startDate === e.endDate ? longDate(e.startDate) : `du ${longDate(e.startDate)} au ${longDate(e.endDate)}`} · {e.courts.length ? courtsText(e.courts) : "aucun terrain indiqué"}{e.bands.length ? ` · ${e.bands.map((b) => ({ MATIN: "matin", APRES_MIDI: "après-midi", SOIR: "soir" } as Record<string, string>)[b]).join(", ")}` : " · toute la journée"}</li>)}</ul></div>
          )}
        </section>
      </Page>
    </>
  );
}
