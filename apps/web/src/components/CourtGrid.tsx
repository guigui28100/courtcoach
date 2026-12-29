import { hm } from "../weekPlan";

export interface PlanCell { court: number; start: number; state: "free" | "booked" | "blocked" | "past"; reason?: string; kind?: string; who?: string[]; mine?: boolean; bookingId?: string; conflict?: string }
export interface CourtPlan {
  date: string; today: string; minDate: string; maxDate: string; canBook: boolean; guestFee: number; horizonDays: number;
  courts: { n: number; label: string; surface: string }[]; hours: number[]; cells: PlanCell[][];
  active: { id: string; date: string; start: number; court: number } | null;
}
export const DAYS_FR = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
export const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const addDays = (d: string, n: number) => new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const longDate = (d: string) => { const x = new Date(`${d}T12:00:00Z`); return `${DAYS_FR[x.getUTCDay()]} ${x.getUTCDate()} ${MONTHS_FR[x.getUTCMonth()]}`; };
export const slotText = (start: number) => `${hm(start)} – ${hm(start + 60)}`;
export const COURT_REASON_ICON: Record<string, string> = { COURS: "Cours", EVENEMENT: "Événement", PARTICULIER: "Particulier" };

// Le planning d'une journée : une colonne par terrain, une ligne par heure. Chaque case dit pourquoi elle n'est pas libre.
export function CourtGrid({ plan, onFree, onBooked, selected }: { plan: CourtPlan; onFree?: (c: PlanCell) => void; onBooked?: (c: PlanCell) => void; selected?: { court: number; start: number } | null }) {
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[330px] [--hc:2.4rem] sm:min-w-[640px] sm:[--hc:3.4rem]" style={{ display: "grid", gridTemplateColumns: "var(--hc) repeat(4, minmax(0, 1fr))", gap: 3 }} role="grid" aria-label={`Terrains, ${longDate(plan.date)}`}>
        <div />
        {plan.courts.map((c) => <div key={c.n} className="rounded bg-ink px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-white sm:px-1 sm:text-sm" role="columnheader"><span className="sm:hidden">C{c.n}</span><span className="max-sm:hidden">{c.label}</span><small className="block text-[10px] font-normal opacity-80 sm:text-xs">{c.surface}</small></div>)}
        {plan.hours.map((h, i) => (
          <div key={h} style={{ display: "contents" }} role="row">
            <div className="flex items-start justify-end pr-0.5 pt-1 text-[11px] font-semibold text-ink sm:pr-1 sm:text-xs" role="rowheader">{hm(h)}</div>
            {plan.cells.map((col) => {
              const c = col[i];
              const label = `${plan.courts[c.court - 1].label}, ${slotText(c.start)} : ${c.state === "free" ? "libre" : c.state === "booked" ? `réservé par ${c.who?.join(" et ")}` : c.state === "past" ? "déjà commencé" : `indisponible, ${c.reason}`}`;
              const isSel = selected?.court === c.court && selected.start === c.start;
              if (c.state === "free") return <button key={c.court} type="button" role="gridcell" aria-label={label} onClick={() => onFree?.(c)} disabled={!onFree}
                className={"min-h-[3.4rem] sm:min-h-[3.6rem] rounded border-2 px-1 text-sm font-semibold " + (isSel ? "border-ink bg-[#d7f0df] text-[#124d2b]" : "border-[#9fd3b0] bg-[#eefaf1] text-[#1f6b3a] hover:bg-[#d7f0df]") + (onFree ? "" : " cursor-default")}>{isSel ? "✔ Choisi" : "Libre"}</button>;
              if (c.state === "booked") return (
                <button key={c.court} type="button" role="gridcell" aria-label={label} title={c.conflict ? `Attention : ${c.conflict}` : label} onClick={() => onBooked?.(c)} disabled={!onBooked}
                  className={"grid min-h-[3.4rem] sm:min-h-[3.6rem] content-center rounded border-2 px-0.5 py-0.5 text-left text-[10px] sm:px-1 sm:text-[11px] font-semibold leading-tight " + (c.mine ? "border-ink bg-[#efe4c8] text-ink" : "border-[#9bb8dc] bg-[#e6eefa] text-[#1f3f6e]") + (onBooked ? "" : " cursor-default")}>
                  {c.who?.map((w, k) => <span key={k} className="truncate">{k ? "+ " : ""}{w}</span>)}{c.mine && <span className="font-normal">Ma réservation</span>}{c.conflict && <span className="font-normal text-bad">⚠ {c.conflict}</span>}
                </button>);
              if (c.state === "blocked") return (
                <div key={c.court} role="gridcell" aria-label={label} title={c.reason}
                  className="grid min-h-[3.4rem] sm:min-h-[3.6rem] content-center rounded border-2 border-line px-0.5 py-0.5 text-[10px] leading-tight text-muted sm:px-1 sm:text-[11px]" style={{ backgroundImage: "repeating-linear-gradient(135deg, #ece6d6 0 6px, #f6f2e7 6px 12px)" }}>
                  <span className="line-clamp-4 break-words font-semibold text-[#5a5342] sm:line-clamp-3">{c.reason}</span>
                </div>);
              return <div key={c.court} role="gridcell" aria-label={label} className="grid min-h-[3.4rem] sm:min-h-[3.6rem] place-items-center rounded border border-line bg-[#f1efe9] text-[11px] text-muted">{c.reason}</div>;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function GridLegend() {
  return (
    <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Légende">
      <span><i className="mr-1 inline-block size-3 rounded-sm border-2 border-[#9fd3b0] bg-[#eefaf1] align-[-2px]" />Libre</span>
      <span><i className="mr-1 inline-block size-3 rounded-sm border-2 border-[#9bb8dc] bg-[#e6eefa] align-[-2px]" />Réservé par des adhérents</span>
      <span><i className="mr-1 inline-block size-3 rounded-sm border-2 border-line align-[-2px]" style={{ backgroundImage: "repeating-linear-gradient(135deg, #ece6d6 0 3px, #f6f2e7 3px 6px)" }} />Pas disponible : le motif dit pourquoi (cours, événement du club, cours particulier)</span>
    </p>
  );
}
