import { Field } from "./ui";
import type { FField } from "../inscription";

// Un champ libre d'un formulaire (texte, choix, case oui / non…) : même affichage pour la famille et pour l'aperçu du coach
export function FieldInput({ f, id, value, onChange }: { f: FField; id: string; value: string | string[] | undefined; onChange: (v: string | string[]) => void }) {
  const lab = f.label + (f.required ? " *" : "");
  if (f.type === "info") return <p className="m-0 whitespace-pre-line rounded border border-line bg-paper p-3 text-sm sm:col-span-2">{f.label}</p>;
  if (f.type === "multi") { const cur = Array.isArray(value) ? value : []; return (
    <fieldset className="grid gap-1.5 sm:col-span-2"><legend className="text-sm font-semibold">{lab}</legend>{f.help && <small className="text-muted">{f.help}</small>}
      <div className="flex flex-wrap gap-2">{f.options.map((o) => { const on = cur.includes(o); return <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? cur.filter((x) => x !== o) : [...cur, o])} className={"min-h-10 rounded-full border-2 px-3 text-sm font-semibold " + (on ? "border-ink bg-ink text-white" : "border-line bg-white")}>{on ? "✔ " : ""}{o}</button>; })}</div></fieldset>); }
  if (f.type === "yesno") return (
    <fieldset className="grid gap-1.5"><legend className="text-sm font-semibold">{lab}</legend>{f.help && <small className="text-muted">{f.help}</small>}
      <div className="flex gap-2">{["oui", "non"].map((o) => <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={"min-h-10 min-w-20 rounded-full border-2 px-4 text-sm font-semibold " + (value === o ? "border-ink bg-ink text-white" : "border-line bg-white")}>{o === "oui" ? "Oui" : "Non"}</button>)}</div></fieldset>);
  if (f.type === "select") return <Field label={lab} id={id} hint={f.help}><select id={id} className="input" value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)}><option value="">— Choisir —</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select></Field>;
  if (f.type === "longtext") return <div className="sm:col-span-2"><Field label={lab} id={id} hint={f.help}><textarea id={id} className="input min-h-20 py-2" maxLength={800} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} /></Field></div>;
  return <Field label={lab} id={id} hint={f.help}><input id={id} className="input" type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} maxLength={200} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} /></Field>;
}
