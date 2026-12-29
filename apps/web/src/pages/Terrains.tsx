import { useEffect, useMemo, useState } from "react";
import { del, get, put } from "../api";
import { useAuth } from "../auth";
import { addDays, CourtGrid, CourtPlan, GridLegend, longDate, PlanCell, slotText } from "../components/CourtGrid";
import { Page, PageHead, TabsBar } from "../components/ui";
import { COURTS, surfaceOf } from "../weekPlan";

interface Member { id: string; name: string; named: boolean; clubMember: boolean; access: boolean; email?: string }
interface Guest { id: string; date: string; start: number; court: number; guestName: string; fee: number; paid: boolean; booker: string }
interface Settings { lessonCourts: number[]; coursesInHolidays: boolean }

// Les terrains vus par le club : le planning du jour (réservations, cours, événements), les adhérents autorisés à réserver, les joueurs extérieurs à encaisser
export default function TerrainsPage() {
  const { me } = useAuth();
  const manage = me?.role === "COACH" || me?.role === "PRESIDENT";
  const [tab, setTab] = useState("plan");
  const tabs: [string, string][] = manage ? [["plan", "Planning des terrains"], ["adherents", "Adhérents autorisés"], ["exterieurs", "Joueurs extérieurs"], ["reglages", "Réglages"]] : [["plan", "Planning des terrains"]];
  return (
    <>
      <PageHead eyebrow="Club" title="Terrains" icon="" />
      <Page>
        {tabs.length > 1 && <TabsBar tabs={tabs} active={tab} onChange={setTab} label="Terrains" />}
        {tab === "plan" ? <DayPlan manage={manage} /> : tab === "adherents" ? <Members coach={me?.role === "COACH"} /> : tab === "exterieurs" ? <Guests /> : <Reglages coach={me?.role === "COACH"} />}
      </Page>
    </>
  );
}

function DayPlan({ manage }: { manage: boolean }) {
  const [date, setDate] = useState("");
  const [plan, setPlan] = useState<CourtPlan | null>(null);
  const [err, setErr] = useState("");
  const [pick, setPick] = useState<PlanCell | null>(null);
  async function load(d?: string) { try { const p = await get<CourtPlan>(`/courts/plan${d ? `?date=${d}` : ""}`); setPlan(p); setDate(p.date); setErr(""); } catch (e) { setErr((e as Error).message); } }
  useEffect(() => { void load(); }, []);
  if (!plan) return err ? <p role="alert" className="font-semibold text-bad">{err}</p> : <p className="text-muted" role="status">Chargement…</p>;
  return (
    <section className="grid gap-3">
      <p className="m-0 text-sm text-muted">Tout ce qui occupe les terrains au même endroit : les <b>cours des profs</b> (planning des profs, avec leurs terrains), les <b>événements du planning du club</b> (tournois, stages, maintenance… validés, avec leurs terrains et leurs moments), les <b>cours particuliers</b> et les <b>réservations des adhérents</b>. Un événement ou un cours ajouté ailleurs apparaît ici tout seul.</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" aria-label="Jour précédent" onClick={() => load(addDays(date, -1))}>‹</button>
        <input type="date" aria-label="Jour affiché" value={date} className="w-auto" onChange={(e) => e.target.value && load(e.target.value)} />
        <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" aria-label="Jour suivant" onClick={() => load(addDays(date, 1))}>›</button>
        <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" onClick={() => load()}>Aujourd'hui</button>
        <b className="capitalize">{longDate(plan.date)}</b>
      </div>
      {err && <p role="alert" className="m-0 font-semibold text-bad">{err}</p>}
      {pick && manage && (
        <div className="flex flex-wrap items-center gap-3 rounded border-2 border-ink bg-white p-3" role="group" aria-label="Réservation choisie">
          <span><b>Court {pick.court}</b>, {slotText(pick.start)} : {pick.who?.join(" et ")}</span>
          <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" onClick={async () => { if (pick.bookingId) { try { await del(`/courts/bookings/${pick.bookingId}`); setPick(null); await load(date); } catch (e) { setErr((e as Error).message); } } }}>Annuler cette réservation</button>
          <button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" onClick={() => setPick(null)}>Fermer</button>
        </div>
      )}
      <CourtGrid plan={plan} onBooked={manage ? setPick : undefined} />
      <GridLegend />
    </section>
  );
}

function Members({ coach }: { coach: boolean }) {
  const [list, setList] = useState<Member[] | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { get<Member[]>("/courts/members").then(setList).catch((e) => setErr((e as Error).message)); }, []);
  const shown = useMemo(() => (list ?? []).filter((m) => (m.name + (m.email ?? "")).toLowerCase().includes(q.toLowerCase())), [list, q]);
  async function toggle(m: Member) {
    setErr("");
    try { await put(`/courts/members/${m.id}`, { access: !m.access }); setList((l) => l && l.map((x) => (x.id === m.id ? { ...x, access: !m.access } : x))); } catch (e) { setErr((e as Error).message); }
  }
  if (!list) return err ? <p role="alert" className="font-semibold text-bad">{err}</p> : <p className="text-muted" role="status">Chargement…</p>;
  return (
    <section className="grid gap-3">
      <p className="m-0 text-sm text-muted">Seuls les adultes que tu autorises ici peuvent réserver un terrain. Leurs <b>noms apparaissent à tous les adhérents autorisés</b> sur le planning. Retirer l'accès annule leurs réservations à venir. {coach ? "" : "Seul le coach peut voir leur e-mail."}</p>
      <label className="grid max-w-sm gap-1 text-sm font-semibold">Chercher un adulte<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="nom ou e-mail" /></label>
      {err && <p role="alert" className="m-0 font-semibold text-bad">{err}</p>}
      <p className="m-0 text-sm font-semibold">{list.filter((m) => m.access).length} adhérent(s) autorisé(s) sur {list.length} comptes adultes</p>
      <ul className="m-0 grid list-none gap-2 p-0">
        {shown.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded border-2 border-line bg-white p-3">
            <div className="min-w-0"><b>{m.named ? m.name : "Sans nom"}</b>{m.clubMember && <span className="ml-2 rounded bg-[#e6eefa] px-2 py-0.5 text-xs font-semibold text-[#1f3f6e]">se déclare adhérent</span>}{m.email && <div className="truncate text-sm text-muted">{m.email}</div>}{!m.named && <div className="text-xs text-[#8a6200]">Cette personne n'a pas écrit son nom : son nom ne s'afficherait pas sur le planning.</div>}</div>
            <button type="button" aria-pressed={m.access} onClick={() => toggle(m)} className={"rounded border-2 px-4 py-2 text-sm font-semibold " + (m.access ? "border-ok bg-[#eaf7ee] text-ok" : "border-line bg-white text-ink hover:bg-ink hover:text-white")}>{m.access ? "✔ Autorisé : retirer" : "Autoriser à réserver"}</button>
          </li>
        ))}
        {!shown.length && <li className="text-muted">Aucun adulte trouvé.</li>}
      </ul>
    </section>
  );
}

function Guests() {
  const [list, setList] = useState<Guest[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { get<Guest[]>("/courts/guests").then(setList).catch((e) => setErr((e as Error).message)); }, []);
  async function toggle(g: Guest) { try { await put(`/courts/bookings/${g.id}/paid`, { paid: !g.paid }); setList((l) => l && l.map((x) => (x.id === g.id ? { ...x, paid: !g.paid } : x))); } catch (e) { setErr((e as Error).message); } }
  if (!list) return err ? <p role="alert" className="font-semibold text-bad">{err}</p> : <p className="text-muted" role="status">Chargement…</p>;
  const due = list.filter((g) => !g.paid).reduce((t, g) => t + g.fee, 0);
  return (
    <section className="grid gap-3">
      <p className="m-0 text-sm text-muted">Les joueurs extérieurs invités par un adhérent règlent 10 € au club (aucun paiement sur le site) : coche « encaissé » quand c'est fait. Liste des 90 derniers jours et des jours à venir.</p>
      <p className="m-0 font-semibold">À encaisser : {due} €</p>
      {err && <p role="alert" className="m-0 font-semibold text-bad">{err}</p>}
      <ul className="m-0 grid list-none gap-2 p-0">
        {list.map((g) => <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 rounded border-2 border-line bg-white p-3"><div><b>{g.guestName}</b> <span className="text-muted">invité par {g.booker}</span><div className="text-sm">{longDate(g.date)}, {slotText(g.start)}, court {g.court} · {g.fee} €</div></div>
          <label className="flex cursor-pointer items-center gap-2 font-semibold"><input type="checkbox" className="size-5" checked={g.paid} onChange={() => toggle(g)} />Encaissé</label></li>)}
        {!list.length && <li className="text-muted">Aucun joueur extérieur pour le moment.</li>}
      </ul>
    </section>
  );
}

function Reglages({ coach }: { coach: boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { get<Settings>("/courts/settings").then(setS).catch((e) => setMsg((e as Error).message)); }, []);
  if (!s) return msg ? <p role="alert" className="font-semibold text-bad">{msg}</p> : <p className="text-muted" role="status">Chargement…</p>;
  async function save(next: Settings) { setS(next); setMsg(""); try { await put("/courts/settings", next); setMsg("Enregistré."); } catch (e) { setMsg((e as Error).message); } }
  return (
    <section className="grid max-w-2xl gap-4">
      <fieldset className="m-0 grid gap-2 rounded border-2 border-line bg-white p-3"><legend className="px-1 font-semibold">Terrains des cours particuliers</legend>
        <p className="m-0 text-sm text-muted">Un cours particulier réservé par un adulte occupe un de ces terrains (le premier libre à cette heure-là). Il n'est donc pas réservable en même temps.</p>
        <div className="flex flex-wrap gap-2">{COURTS.map((c) => { const on = s.lessonCourts.includes(c); return <label key={c} className={"flex items-center gap-2 rounded border-2 px-3 py-2 text-sm font-semibold " + (on ? "border-ink bg-[#efe4c8]" : "border-line bg-white")}><input type="checkbox" className="size-5" disabled={!coach} checked={on} onChange={() => save({ ...s, lessonCourts: on ? s.lessonCourts.filter((x) => x !== c) : [...s.lessonCourts, c].sort() })} />Court {c} <span className="font-normal text-muted">{surfaceOf(c)}</span></label>; })}</div>
      </fieldset>
      <label className="flex items-start gap-3 rounded border-2 border-line bg-white p-3 font-semibold"><input type="checkbox" className="mt-0.5 size-5" disabled={!coach} checked={s.coursesInHolidays} onChange={() => save({ ...s, coursesInHolidays: !s.coursesInHolidays })} /><span>Les cours du club ont aussi lieu pendant les vacances scolaires et les jours fériés<small className="block font-normal text-muted">Décoché : les cours du planning des profs ne bloquent pas les terrains pendant les vacances (zone C) et les jours fériés. Les dates « début des cours » et « fin des cours » du planning du club sont aussi respectées.</small></span></label>
      {!coach && <p className="m-0 text-sm text-muted">Seul le coach modifie ces réglages.</p>}
      {msg && <p role="status" className="m-0 font-semibold text-ok">{msg}</p>}
    </section>
  );
}
