import { Field } from "./ui";
import { CATS, CLASSES, Formula } from "../inscription";

// Éditeur de formules (nom, âges, options avec prix, créneaux) : utilisé par les inscriptions des adhérents ET par les formulaires libres
export function FormulasEditor({ formulas, onChange, max = 20, classes = false }: { formulas: Formula[]; onChange: (f: Formula[]) => void; max?: number; classes?: boolean }) {
  const c = { formulas };
  const ch = (p: { formulas: Formula[] }) => onChange(p.formulas);
  const chF = (i: number, p: Partial<Formula>) => ch({ formulas: c.formulas.map((f, k) => (k === i ? { ...f, ...p } : f)) });
  const newId = (pre: string) => pre + Math.random().toString(36).slice(2, 7);
  return (
    <>
      {c.formulas.map((f, i) => (
        <div key={f.id} className="grid gap-3 rounded border-2 border-line bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem_6rem]"><Field label="Nom de la formule" id={`f${i}-n`}><input id={`f${i}-n`} className="input" value={f.name} onChange={(e) => chF(i, { name: e.target.value })} /></Field><Field label="Âge min" id={`f${i}-a`}><input id={`f${i}-a`} type="number" min={0} className="input" value={f.ageMin} onChange={(e) => chF(i, { ageMin: Number(e.target.value) })} /></Field><Field label="Âge max" id={`f${i}-b`}><input id={`f${i}-b`} type="number" min={0} className="input" value={f.ageMax} onChange={(e) => chF(i, { ageMax: Number(e.target.value) })} /></Field></div>
          {classes && <fieldset className="grid gap-1.5"><legend className="text-sm font-semibold">Classes ou situations concernées <span className="font-normal text-muted">(rien de coché = toutes ; en plus de l'âge)</span></legend>
            <div className="flex flex-wrap gap-1.5">{CLASSES.map((cl) => { const on = (f.classes ?? []).includes(cl.id); return <button key={cl.id} type="button" aria-pressed={on} onClick={() => chF(i, { classes: on ? (f.classes ?? []).filter((x) => x !== cl.id) : [...(f.classes ?? []), cl.id] })} className={"min-h-9 rounded-full border-2 px-3 text-sm font-semibold " + (on ? "border-ink bg-ink text-white" : "border-line bg-white")}>{on ? "✔ " : ""}{cl.label}</button>; })}</div></fieldset>}
          {classes && <fieldset className="grid gap-1.5"><legend className="text-sm font-semibold">Catégories sportives concernées <span className="font-normal text-muted">(rien de coché = toutes)</span></legend>
            <div className="flex flex-wrap gap-1.5">{CATS.map((ct) => { const on = (f.cats ?? []).includes(ct.id); return <button key={ct.id} type="button" aria-pressed={on} onClick={() => chF(i, { cats: on ? (f.cats ?? []).filter((x) => x !== ct.id) : [...(f.cats ?? []), ct.id] })} className={"min-h-9 rounded-full border-2 px-3 text-sm font-semibold " + (on ? "border-ink bg-ink text-white" : "border-line bg-white")}>{on ? "✔ " : ""}{ct.label}</button>; })}</div></fieldset>}
          <Field label="Description" id={`f${i}-d`}><input id={`f${i}-d`} className="input" value={f.desc} onChange={(e) => chF(i, { desc: e.target.value })} /></Field>
          <div className="grid gap-2"><b className="text-sm">Options et prix</b>
            {f.variants.map((v, j) => <div key={v.id} className="grid gap-2 sm:grid-cols-[1fr_7rem_7rem_auto]"><input aria-label="Nom de l'option" className="input" value={v.label} onChange={(e) => chF(i, { variants: f.variants.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) })} /><label className="flex items-center gap-1 text-sm">Prix € <input aria-label="Prix en euros" type="number" min={0} className="input" value={v.price} onChange={(e) => chF(i, { variants: f.variants.map((x, k) => (k === j ? { ...x, price: Number(e.target.value) } : x)) })} /></label><label className="flex items-center gap-1 text-sm">Créneaux à choisir <input aria-label="Créneaux à choisir" type="number" min={0} max={5} className="input" value={v.count} onChange={(e) => chF(i, { variants: f.variants.map((x, k) => (k === j ? { ...x, count: Number(e.target.value) } : x)) })} /></label><button className="btn-outline btn-sm" disabled={f.variants.length < 2} onClick={() => chF(i, { variants: f.variants.filter((_, k) => k !== j) })}>Retirer</button></div>)}
            {f.variants.length < 8 && <button className="btn-outline btn-sm justify-self-start" onClick={() => chF(i, { variants: [...f.variants, { id: newId("v"), label: "", price: 0, count: 0 }] })}>＋ Ajouter une option</button>}
          </div>
          <div className="grid gap-2"><b className="text-sm">Créneaux proposés (jours et horaires)</b>
            <div className="flex flex-wrap gap-2">{f.slots.map((s, j) => <span key={s.id} className="flex items-center gap-1 rounded border border-line bg-paper p-1"><input aria-label={`Créneau ${j + 1}`} className="input min-h-9 w-56" value={s.label} onChange={(e) => chF(i, { slots: f.slots.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) })} /><button type="button" aria-label="Retirer ce créneau" className="btn-outline btn-sm" onClick={() => chF(i, { slots: f.slots.filter((_, k) => k !== j) })}>✕</button></span>)}</div>
            {f.slots.length < 40 && <button className="btn-outline btn-sm justify-self-start" onClick={() => chF(i, { slots: [...f.slots, { id: newId("c"), label: "" }] })}>＋ Ajouter un créneau</button>}
          </div>
          <div className="flex justify-end"><button className="btn-danger btn-sm" onClick={() => { if (window.confirm(`Retirer la formule « ${f.name} » ?`)) ch({ formulas: c.formulas.filter((_, k) => k !== i) }); }}>Retirer cette formule</button></div>
        </div>))}
      {c.formulas.length < max && <button className="btn-outline justify-self-start" onClick={() => ch({ formulas: [...c.formulas, { id: newId("f"), name: "Nouvelle formule", desc: "", ageMin: 0, ageMax: 120, variants: [{ id: newId("v"), label: "Adhésion", price: 0, count: 0 }], slots: [], slotsHelp: "" }] })}>＋ Ajouter une formule</button>}
    </>
  );
}
