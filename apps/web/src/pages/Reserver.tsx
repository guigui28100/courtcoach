import { useEffect, useState } from "react";
import { del, get, post } from "../api";
import { CourtGrid, CourtPlan, GridLegend, longDate, addDays, PlanCell, slotText } from "../components/CourtGrid";
import { Notice, Page, PageHead } from "../components/ui";

interface Partner { id: string; name: string }
type Step = "grid" | "who" | "done";

// Réserver un terrain : l'adhérent voit tout ce qui est occupé (cours, événements du club, autres adhérents avec leurs noms), touche une case libre, choisit avec qui il joue.
export default function ReserverPage() {
  const [date, setDate] = useState<string | null>(null);
  const [plan, setPlan] = useState<CourtPlan | null>(null);
  const [denied, setDenied] = useState("");
  const [err, setErr] = useState("");
  const [step, setStep] = useState<Step>("grid");
  const [sel, setSel] = useState<PlanCell | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [mode, setMode] = useState<"adherent" | "exterieur">("adherent");
  const [partnerId, setPartnerId] = useState("");
  const [guest, setGuest] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ court: number; date: string; start: number; guestFee: number } | null>(null);

  async function load(d?: string) {
    setErr("");
    try { const p = await get<CourtPlan>(`/courts/plan${d ? `?date=${d}` : ""}`); setPlan(p); setDate(p.date); setDenied(""); }
    catch (e) { const m = (e as Error).message; if (!plan) setDenied(m); else setErr(m); }
  }
  useEffect(() => { void load(); get<Partner[]>("/courts/partners").then(setPartners).catch(() => setPartners([])); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  if (denied) return <Notice eyebrow="Terrains" title="Accès pas encore activé">{denied}</Notice>;
  if (!plan) return <><PageHead eyebrow="Adhérents" title="Réserver un terrain" icon="" /><Page><p className="text-muted" role="status">Chargement…</p></Page></>;
  const days = Array.from({ length: plan.horizonDays + 1 }, (_, i) => addDays(plan.today, i));
  const blocked = !!plan.active;

  async function confirm() {
    if (!sel) return;
    setBusy(true); setErr("");
    try {
      const r = await post<{ court: number; date: string; start: number; guestFee: number }>("/courts/bookings", { court: sel.court, date: plan!.date, start: sel.start, ...(mode === "adherent" ? { partnerId } : { guestName: guest.trim() }) });
      setDone(r); setStep("done"); setSel(null); setPartnerId(""); setGuest(""); await load(plan!.date);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function cancel(id: string) {
    setErr("");
    try { await del(`/courts/bookings/${id}`); await load(plan!.date); } catch (e) { setErr((e as Error).message); }
  }
  const canGo = mode === "adherent" ? !!partnerId : guest.trim().length >= 2;

  return (
    <>
      <PageHead eyebrow="Adhérents" title="Réserver un terrain" icon="" />
      <Page>
        <div className="grid gap-4">
          <p className="m-0 rounded border-2 border-line bg-[#faf7ef] p-3 text-sm">Les terrains se réservent <b>1 heure</b>, <b>avec un autre adhérent</b>, au plus <b>{plan.horizonDays} jours à l'avance</b>, et <b>une réservation à la fois</b> : tu pourras en faire une autre quand la tienne sera terminée. Avec un joueur extérieur au club, c'est <b>{plan.guestFee} € pour lui</b>, à régler au club.</p>
          {err && <p role="alert" className="m-0 rounded border-2 border-bad bg-[#fdf0ee] p-3 font-semibold text-bad">{err}</p>}

          {plan.active && (
            <div className="rounded border-2 border-ink bg-[#efe4c8] p-3" role="status">
              <b>Ta réservation en cours</b> : {longDate(plan.active.date)}, {slotText(plan.active.start)}, court {plan.active.court}.
              <div className="mt-2 flex flex-wrap items-center gap-3"><button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" onClick={() => cancel(plan.active!.id)}>Annuler cette réservation</button><span className="text-sm text-muted">Tant qu'elle n'est pas terminée, tu ne peux pas en faire une autre.</span></div>
            </div>
          )}

          {step === "done" && done && (
            <div className="grid gap-2 rounded border-2 border-ok bg-[#eaf7ee] p-4" role="status">
              <b className="text-lg text-ok">C'est réservé</b>
              <p className="m-0">Court {done.court}, {longDate(done.date)}, {slotText(done.start)}.{done.guestFee ? ` Ton joueur extérieur règle ${done.guestFee} € au club.` : ""}</p>
              <div><button type="button" className="btn-ink btn-sm" onClick={() => { setStep("grid"); setDone(null); }}>Voir le planning</button></div>
            </div>
          )}

          {step === "who" && sel && (
            <div className="grid gap-3 rounded border-2 border-ink bg-white p-4">
              <h2 className="m-0 text-xl">Avec qui joues-tu ?</h2>
              <p className="m-0 font-semibold">Court {sel.court} · {longDate(plan.date)} · {slotText(sel.start)}</p>
              <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Type de partenaire">
                <button type="button" aria-pressed={mode === "adherent"} onClick={() => setMode("adherent")} className={"rounded border-2 p-3 text-left font-semibold " + (mode === "adherent" ? "border-ink bg-[#efe4c8]" : "border-line bg-white")}>Un adhérent du club<small className="block font-normal text-muted">gratuit</small></button>
                <button type="button" aria-pressed={mode === "exterieur"} onClick={() => setMode("exterieur")} className={"rounded border-2 p-3 text-left font-semibold " + (mode === "exterieur" ? "border-ink bg-[#efe4c8]" : "border-line bg-white")}>Un joueur extérieur au club<small className="block font-normal text-muted">{plan.guestFee} € pour lui, à régler au club</small></button>
              </div>
              {mode === "adherent" ? (
                <label className="grid gap-1 text-sm font-semibold">Ton partenaire
                  <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)}><option value="">Choisis un adhérent…</option>{partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                  {!partners.length && <span className="font-normal text-muted">Aucun autre adhérent n'est encore autorisé à réserver.</span>}
                </label>
              ) : (
                <div className="grid gap-2">
                  <label className="grid gap-1 text-sm font-semibold">Prénom du joueur extérieur<input value={guest} maxLength={40} onChange={(e) => setGuest(e.target.value)} placeholder="ex. Léa" /></label>
                  <p className="m-0 rounded border-2 border-[#c9ac00] bg-[#fff8d6] p-2 text-sm font-semibold text-[#5c4300]">Joueur extérieur : {plan.guestFee} € à régler au club par cette personne. Il n'y a aucun paiement sur le site.</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2"><button type="button" className="btn-clay" disabled={!canGo || busy} onClick={confirm}>Réserver</button><button type="button" className="btn-outline bg-white hover:bg-ink hover:text-white" onClick={() => { setStep("grid"); setSel(null); setErr(""); }}>Annuler</button></div>
            </div>
          )}

          {step !== "who" && (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Jour">
                {days.map((d, i) => <button key={d} type="button" aria-pressed={d === date} onClick={() => { void load(d); setSel(null); }} className={"rounded border-2 px-3 py-2 text-left text-sm font-semibold " + (d === date ? "border-ink bg-ink text-white" : "border-line bg-white text-ink")}>{i === 0 ? "Aujourd'hui" : i === 1 ? "Demain" : longDate(d).split(" ")[0]}<small className="block font-normal opacity-80">{longDate(d).split(" ").slice(1).join(" ")}</small></button>)}
              </div>
              <h2 className="m-0 text-xl capitalize">{longDate(plan.date)}</h2>
              <CourtGrid plan={plan} selected={sel} onFree={blocked ? undefined : (c) => { setSel(c); setStep("who"); setErr(""); }} />
              {blocked && <p className="m-0 text-sm font-semibold text-[#8a6200]">Tu as déjà une réservation en cours : tu pourras choisir un autre créneau quand elle sera terminée.</p>}
              <GridLegend />
            </>
          )}
        </div>
      </Page>
    </>
  );
}
