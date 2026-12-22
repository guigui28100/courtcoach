import { ReactNode, useEffect, useMemo, useState } from "react";
import { del, get, patch, post, put } from "../api";
import { Empty, Err, Field, Skeleton } from "../components/ui";
import { FormulasEditor } from "../components/FormulasEditor";
import { PrintHost } from "../components/ProgressionViews";
import { download } from "../clubExport";
import { ageAt, euro, FField, FormConfig, Line } from "../inscription";

// Formulaires libres (stages, animations…) : le coach crée un formulaire, décide de tout (questions, formules, prix, dates), donne le lien et lit les réponses.
type Resp = { id: string; ref: string; createdAt: string; status: string; note: string; total: number; data: { contact: Record<string, string>; people: { firstName: string; lastName: string; birthDate: string; formulaId: string; variantId: string; slots: string[]; answers: Record<string, string> }[]; lines: Line[]; answers: Record<string, string>; payment: string; message: string; consent: { image: boolean } } };
type Item = { id: string; slug: string; title: string; open: boolean; count: number };
const STATUS: [string, string, string][] = [["NEW", "Nouvelle", "#8a5a1a"], ["CONFIRMED", "Confirmée", "#1f5aa6"], ["PLACED", "Placée", "#1f7a45"], ["CANCELLED", "Annulée", "#6b6455"]];
const TYPES: [FField["type"], string][] = [["text", "Texte court"], ["longtext", "Texte long"], ["number", "Nombre"], ["date", "Date"], ["select", "Choix dans une liste"], ["multi", "Plusieurs choix à cocher"], ["yesno", "Oui / non"], ["info", "Simple information (pas de réponse)"]];
const cell = (v: string | number) => { let s = String(v ?? "").replace(/\r?\n/g, " "); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
const csv = (head: string[], rows: (string | number)[][]) => "\ufeff" + [head, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
const dmy = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");
const today = () => new Date().toISOString().slice(0, 10);
const newId = (p: string) => p + Math.random().toString(36).slice(2, 7);

export default function FormsPanel() {
  const [items, setItems] = useState<Item[] | null>(null); const [openId, setOpenId] = useState(""); const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false); const [title, setTitle] = useState(""); const [tpl, setTpl] = useState("stage");
  const load = () => get<Item[]>("/forms").then(setItems).catch((e) => setErr((e as Error).message));
  useEffect(() => { load(); }, []);
  if (openId) return <Detail id={openId} onBack={() => { setOpenId(""); load(); }} />;
  if (!items) return err ? <Err msg={err} /> : <Skeleton />;
  async function create() { setErr(""); try { const r = await post<{ id: string }>("/forms", { title: title.trim() || "Nouveau formulaire", template: tpl }); setCreating(false); setTitle(""); setOpenId(r.id); } catch (e) { setErr((e as Error).message); } }
  const TPL: [string, string, string][] = [["stage", "🎾 Stage", "Formules, journées au choix, tailles de vêtements, remarques…"], ["animation", "🎉 Animation", "Participation simple, adulte ou enfant, gratuite ou payante"], ["vierge", "📝 Vierge", "Tu construis tout toi-même"]];
  return (
    <section className="grid gap-4">
      <p className="m-0 max-w-3xl text-muted">Crée un formulaire pour un stage, une animation, une soirée… Tu décides de tout : le titre, les questions, les formules et les prix, la date limite. Il a son propre lien à mettre sur le site du club.</p>
      <Err msg={err} />
      {!creating ? <button className="btn-clay justify-self-start" onClick={() => setCreating(true)}>＋ Nouveau formulaire</button> : (
        <div className="grid gap-3 rounded border-2 border-ink bg-white p-4">
          <Field label="Nom du formulaire" id="nf-t"><input id="nf-t" className="input" placeholder="ex. Stage des vacances de février" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Modèle de départ">{TPL.map(([k, l, d]) => <label key={k} className={"cursor-pointer rounded border-2 p-3 " + (tpl === k ? "border-ink bg-champagne-soft" : "border-line bg-paper")}><input type="radio" className="sr-only" name="tpl" checked={tpl === k} onChange={() => setTpl(k)} /><b>{l}</b><span className="mt-1 block text-sm text-muted">{d}</span></label>)}</div>
          <div className="flex gap-2"><button className="btn-ink" onClick={create}>Créer et régler</button><button className="btn-outline" onClick={() => setCreating(false)}>Annuler</button></div>
        </div>)}
      {!items.length && !creating && <Empty>Aucun formulaire pour le moment.</Empty>}
      <ul className="m-0 grid gap-2 p-0" style={{ listStyle: "none" }}>{items.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded border border-line bg-white p-3">
          <span><b className="text-lg">{f.title}</b><span className="ml-2 text-sm text-muted">{f.open ? "🟢 ouvert" : "🔴 fermé"} · {f.count} réponse{f.count > 1 ? "s" : ""}</span></span>
          <button className="btn-ink btn-sm" onClick={() => setOpenId(f.id)}>Ouvrir</button>
        </li>))}</ul>
    </section>
  );
}

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const [d, setD] = useState<{ id: string; slug: string; config: FormConfig; responses: Resp[] } | null>(null); const [tab, setTab] = useState("rep"); const [err, setErr] = useState("");
  const load = () => get<{ id: string; slug: string; config: FormConfig; responses: Resp[] }>(`/forms/admin/${id}`).then(setD).catch((e) => setErr((e as Error).message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return err ? <Err msg={err} /> : <Skeleton />;
  const news = d.responses.filter((r) => r.status === "NEW").length;
  const tabs: [string, string][] = [["rep", `Réponses (${d.responses.length})${news ? ` · ${news} nouvelles` : ""}`], ["build", "Construire le formulaire"], ["lien", "Lien"]];
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3"><button className="btn-outline btn-sm" onClick={onBack}>← Tous les formulaires</button><h2 className="m-0 text-2xl">{d.config.title}</h2><span className="text-sm text-muted">{d.config.open ? "🟢 ouvert" : "🔴 fermé"}</span></div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Formulaire">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={"min-h-10 rounded-full border-2 px-4 text-sm font-semibold " + (tab === k ? "border-ink bg-ink text-white" : "border-line bg-white")}>{l}</button>)}</div>
      <Err msg={err} />
      {tab === "rep" && <Responses d={d} reload={load} />}
      {tab === "build" && <Builder id={d.id} cfg={d.config} onSaved={(config) => setD({ ...d, config })} />}
      {tab === "lien" && <LinkBox d={d} onSaved={(config) => setD({ ...d, config })} onDeleted={onBack} />}
    </section>
  );
}

// ───── Réponses et exports
function Responses({ d, reload }: { d: { id: string; config: FormConfig; responses: Resp[] }; reload: () => void }) {
  const c = d.config; const [filter, setFilter] = useState("ALL"); const [print, setPrint] = useState<ReactNode[] | null>(null);
  const act = d.responses.filter((r) => r.status !== "CANCELLED");
  const rows = useMemo(() => act.flatMap((r) => r.data.people.map((p, i) => ({ r, p, line: r.data.lines[i] }))), [d.responses]); // eslint-disable-line react-hooks/exhaustive-deps
  const fo = (fid: string) => c.formulas.find((f) => f.id === fid);
  const slotTxt = (p: Resp["data"]["people"][number]) => p.slots.map((s) => fo(p.formulaId)?.slots.find((x) => x.id === s)?.label ?? s).join(" + ");
  const varTxt = (p: Resp["data"]["people"][number]) => fo(p.formulaId)?.variants.find((v) => v.id === p.variantId)?.label ?? "";
  const file = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 30);
  const exportAll = () => download(`${file(c.title)}-inscrits-${today()}.csv`, "text/csv", csv(
    ["Référence", "Date", "Statut", "Nom", "Prénom", ...(c.askBirth ? ["Naissance", "Âge"] : []), ...(c.formulas.length ? ["Formule", "Option", "Créneaux", "Tarif de base", "Réduction %", "Tarif à payer"] : []), ...c.personFields.filter((q) => q.type !== "info").map((q) => q.label), ...c.globalFields.filter((q) => q.type !== "info").map((q) => q.label), "Contact", "E-mail", "Téléphone", "Adresse", "Paiement", "Photos", "Message", "Note du club"],
    rows.map(({ r, p, line }) => [r.ref, dmy(r.createdAt.slice(0, 10)), STATUS.find((s) => s[0] === r.status)?.[1] ?? r.status, p.lastName, p.firstName, ...(c.askBirth ? [dmy(p.birthDate), p.birthDate ? ageAt(p.birthDate) : ""] : []), ...(c.formulas.length ? [fo(p.formulaId)?.name ?? "", varTxt(p), slotTxt(p), line?.base ?? 0, line?.percent ?? 0, line?.final ?? 0] : []), ...c.personFields.filter((q) => q.type !== "info").map((q) => p.answers[q.id] ?? ""), ...c.globalFields.filter((q) => q.type !== "info").map((q) => r.data.answers[q.id] ?? ""), `${r.data.contact.firstName} ${r.data.contact.lastName}`, r.data.contact.email, r.data.contact.phone, r.data.contact.address, r.data.payment, r.data.consent.image ? "oui" : "non", r.data.message, r.note])));
  const hasSlots = c.formulas.some((f) => f.slots.length);
  const exportSlots = () => { const out: (string | number)[][] = []; for (const f of c.formulas) for (const s of f.slots.length ? f.slots : [{ id: "", label: "(tous)" }]) for (const { r, p } of rows) if (p.formulaId === f.id && (s.id === "" || p.slots.includes(s.id))) out.push([f.name, s.label, p.lastName, p.firstName, p.birthDate ? ageAt(p.birthDate) : "", varTxt(p), r.data.contact.phone, r.ref]); download(`${file(c.title)}-par-creneau-${today()}.csv`, "text/csv", csv(["Formule", "Créneau", "Nom", "Prénom", "Âge", "Option", "Téléphone du contact", "Référence"], out)); };
  const printSheet = () => {
    const blocks: { title: string; people: typeof rows }[] = [];
    for (const f of c.formulas.length ? c.formulas : [{ id: "", name: "Inscrits", slots: [] as { id: string; label: string }[] }]) for (const s of f.slots.length ? f.slots : [{ id: "", label: "" }]) { const people = rows.filter(({ p }) => p.formulaId === f.id && (s.id === "" || p.slots.includes(s.id))).sort((a, b) => a.p.lastName.localeCompare(b.p.lastName)); if (people.length) blocks.push({ title: [f.name, s.label].filter(Boolean).join(" · "), people }); }
    setPrint([<div key="p" style={{ width: "210mm", minHeight: "297mm", padding: "14mm", boxSizing: "border-box", background: "#fff", color: "#17140f", fontFamily: "DM Sans, sans-serif" }}>
      <div style={{ fontSize: 12, letterSpacing: 1, color: "#8a6a2a" }}>TENNIS CLUB HOUDAN · FEUILLE DE PRÉSENCE</div><h1 style={{ fontFamily: "Cormorant Garamond, serif", fontSize: 30, margin: "4px 0 14px" }}>{c.title}</h1>
      {blocks.map((b, i) => <div key={i} style={{ marginBottom: 16 }}><h2 style={{ fontSize: 15, margin: "0 0 4px", borderBottom: "2px solid #17140f" }}>{b.title} <span style={{ fontWeight: 400, fontSize: 12 }}>· {b.people.length} inscrit{b.people.length > 1 ? "s" : ""}</span></h2>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}><tbody>{b.people.map(({ r, p }, k) => <tr key={k} style={{ borderBottom: "1px solid #ccc", height: 24 }}><td><b>{p.lastName.toUpperCase()}</b> {p.firstName}</td><td style={{ width: 60 }}>{p.birthDate ? `${ageAt(p.birthDate)} ans` : ""}</td><td style={{ width: 110 }}>{r.data.contact.phone}</td><td style={{ width: 48, textAlign: "center" }}>☐ présent</td><td style={{ width: 44, textAlign: "center" }}>☐ payé</td></tr>)}</tbody></table></div>)}</div>]);
  };
  async function setStatus(r: Resp, status: string) { await patch(`/forms/admin/${d.id}/responses/${r.id}`, { status }); reload(); }
  async function saveNote(r: Resp, note: string) { if (note !== r.note) { await patch(`/forms/admin/${d.id}/responses/${r.id}`, { note }); reload(); } }
  async function remove(r: Resp) { if (window.confirm(`Supprimer définitivement la réponse ${r.ref} (${r.data.contact.lastName}) ?`)) { await del(`/forms/admin/${d.id}/responses/${r.id}`); reload(); } }
  const shown = d.responses.filter((r) => filter === "ALL" || r.status === filter);
  return (
    <div className="grid gap-4">
      <div className="grid gap-2 rounded border-2 border-ink bg-white p-3"><b>📤 Exports</b><div className="flex flex-wrap gap-2">
        <button className="btn-ink" onClick={exportAll} disabled={!rows.length}>Liste des inscrits (Excel)</button>
        {hasSlots && <button className="btn-outline" onClick={exportSlots} disabled={!rows.length}>Par formule et créneau (Excel)</button>}
        <button className="btn-outline" onClick={printSheet} disabled={!rows.length}>Feuille de présence à imprimer / PDF</button></div>
        <p className="m-0 text-sm text-muted">Les réponses annulées ne sont pas comptées. Tout est fabriqué dans ton navigateur.</p></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer">{[["ALL", "Toutes", d.responses.length] as const, ...STATUS.map(([k, l]) => [k, l, d.responses.filter((r) => r.status === k).length] as const)].map(([k, l, n]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={"min-h-10 rounded-full border-2 px-3 text-sm font-semibold " + (filter === k ? "border-ink bg-ink text-white" : "border-line bg-white")}>{l} ({n})</button>)}</div>
      {!shown.length && <Empty>Aucune réponse pour le moment.</Empty>}
      {shown.map((r) => { const k = r.data.contact; const col = STATUS.find((s) => s[0] === r.status)?.[2] ?? "#6b6455"; return (
        <article key={r.id} className="grid gap-2 rounded border border-line bg-white p-4" style={{ borderLeft: `6px solid ${col}` }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-lg">{k.lastName.toUpperCase()} {k.firstName}</b><span className="text-sm text-muted">N° {r.ref} · {dmy(r.createdAt.slice(0, 10))}{r.total > 0 && <> · <b>{euro(r.total)}</b></>}</span></div>
          <p className="m-0 text-sm"><a href={`mailto:${k.email}`}>{k.email}</a> · <a href={`tel:${k.phone.replace(/[^0-9+]/g, "")}`}>{k.phone}</a>{r.data.payment && ` · règlement : ${r.data.payment}`}</p>
          <ul className="m-0 grid gap-1 p-0" style={{ listStyle: "none" }}>{r.data.people.map((p, i) => <li key={i} className="text-sm"><b>{p.firstName} {p.lastName}</b>{p.birthDate && ` (${ageAt(p.birthDate)} ans)`}{p.formulaId && <> · {fo(p.formulaId)?.name ?? p.formulaId} · {varTxt(p)}{p.slots.length > 0 && <> · <b>{slotTxt(p)}</b></>}</>}{r.data.lines[i]?.base > 0 && <span className="text-muted"> · {euro(r.data.lines[i].final)}{r.data.lines[i].percent ? ` (−${r.data.lines[i].percent} %)` : ""}</span>}{c.personFields.map((q) => (p.answers[q.id] ? ` · ${q.label} : ${p.answers[q.id]}` : "")).join("")}</li>)}</ul>
          {c.globalFields.some((q) => r.data.answers[q.id]) && <p className="m-0 text-sm">{c.globalFields.map((q) => (r.data.answers[q.id] ? `${q.label} : ${r.data.answers[q.id]}` : "")).filter(Boolean).join(" · ")}</p>}
          {r.data.message && <p className="m-0 text-sm italic">« {r.data.message} »</p>}
          <div className="flex flex-wrap items-end gap-2"><Field label="Statut" id={`s-${r.id}`}><select id={`s-${r.id}`} className="input" value={r.status} onChange={(e) => setStatus(r, e.target.value)}>{STATUS.map(([a, l]) => <option key={a} value={a}>{l}</option>)}</select></Field>
            <div className="grid min-w-[12rem] flex-1"><Field label="Note du club (privée)" id={`n-${r.id}`}><input id={`n-${r.id}`} className="input" defaultValue={r.note} maxLength={500} onBlur={(e) => saveNote(r, e.target.value)} /></Field></div>
            <button className="btn-danger btn-sm" onClick={() => remove(r)}>Supprimer</button></div>
        </article>); })}
      <PrintHost pages={print} onDone={() => setPrint(null)} />
    </div>
  );
}

// ───── Construire le formulaire
function FieldsEditor({ fields, onChange, max, empty }: { fields: FField[]; onChange: (f: FField[]) => void; max: number; empty: string }) {
  const up = (i: number, p: Partial<FField>) => onChange(fields.map((f, k) => (k === i ? { ...f, ...p } : f)));
  const move = (i: number, dir: -1 | 1) => { const j = i + dir; if (j < 0 || j >= fields.length) return; const a = [...fields]; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
  return (
    <div className="grid gap-2">
      {!fields.length && <p className="m-0 text-sm text-muted">{empty}</p>}
      {fields.map((f, i) => (
        <div key={f.id} className="grid gap-2 rounded border border-line bg-paper p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_14rem]"><input aria-label={`Intitulé ${i + 1}`} className="input" placeholder={f.type === "info" ? "Le texte à afficher" : "La question"} value={f.label} onChange={(e) => up(i, { label: e.target.value })} />
            <select aria-label="Type de réponse" className="input" value={f.type} onChange={(e) => up(i, { type: e.target.value as FField["type"] })}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          {(f.type === "select" || f.type === "multi") && <textarea aria-label="Les choix, un par ligne" className="input min-h-20 py-2" placeholder={"Les choix, un par ligne\nex. S\nM\nL"} value={f.options.join("\n")} onChange={(e) => up(i, { options: e.target.value.split("\n") })} />}
          {f.type !== "info" && <input aria-label="Aide (facultatif)" className="input" placeholder="Une petite aide sous la question (facultatif)" value={f.help} onChange={(e) => up(i, { help: e.target.value })} />}
          <div className="flex flex-wrap items-center gap-2">{f.type !== "info" && <label className="flex items-center gap-1 text-sm"><input type="checkbox" className="size-5" checked={f.required} onChange={(e) => up(i, { required: e.target.checked })} /> Obligatoire</label>}
            <span className="ml-auto flex gap-1"><button type="button" aria-label="Monter" className="btn-outline btn-sm" disabled={i === 0} onClick={() => move(i, -1)}>▲</button><button type="button" aria-label="Descendre" className="btn-outline btn-sm" disabled={i === fields.length - 1} onClick={() => move(i, 1)}>▼</button><button type="button" className="btn-danger btn-sm" onClick={() => onChange(fields.filter((_, k) => k !== i))}>Retirer</button></span></div>
        </div>))}
      {fields.length < max && <button type="button" className="btn-outline btn-sm justify-self-start" onClick={() => onChange([...fields, { id: newId("q"), label: "", type: "text", required: false, options: [], help: "" }])}>＋ Ajouter une question</button>}
    </div>
  );
}

function Builder({ id, cfg, onSaved }: { id: string; cfg: FormConfig; onSaved: (c: FormConfig) => void }) {
  const [c, setC] = useState(cfg); const [dirty, setDirty] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const ch = (p: Partial<FormConfig>) => { setC((x) => ({ ...x, ...p })); setDirty(true); };
  async function save() { setMsg(null); try { const r = await put<FormConfig>(`/forms/admin/${id}`, { data: c }); setC(r); onSaved(r); setDirty(false); setMsg({ ok: true, t: "Enregistré." }); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); } }
  const box = "grid gap-3 rounded border border-line bg-white p-4";
  return (
    <div className="grid max-w-4xl gap-5">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-chalk py-2"><button className="btn-ink" disabled={!dirty} onClick={save}>Enregistrer</button>{dirty && <span className="text-sm font-semibold text-[#8a6200]">● Pas encore enregistré</span>}{msg && <span role="status" className={"font-semibold " + (msg.ok ? "text-ok" : "text-bad")}>{msg.t}</span>}</div>
      <div className={box}><h3 className="m-0 text-xl">1 · Le formulaire</h3>
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-5" checked={c.open} onChange={(e) => ch({ open: e.target.checked })} /> Le formulaire est ouvert</label>
        <Field label="Titre" id="b-t"><input id="b-t" className="input" value={c.title} onChange={(e) => ch({ title: e.target.value })} /></Field>
        <Field label="Texte d'accueil (dates, lieu, présentation…)" id="b-i"><textarea id="b-i" className="input min-h-28 py-2" value={c.intro} onChange={(e) => ch({ intro: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Date limite d'inscription (facultatif)" id="b-d"><input id="b-d" type="date" className="input" value={c.closeDate} onChange={(e) => ch({ closeDate: e.target.value })} /></Field><Field label="Nombre maximum d'inscriptions (0 = pas de limite)" id="b-m"><input id="b-m" type="number" min={0} className="input" value={c.maxResponses} onChange={(e) => ch({ maxResponses: Number(e.target.value) })} /></Field></div>
        <Field label="Message après l'inscription" id="b-th"><textarea id="b-th" className="input min-h-20 py-2" value={c.thanks} onChange={(e) => ch({ thanks: e.target.value })} /></Field>
        <Field label="E-mail du club (affiché aux familles)" id="b-em"><input id="b-em" className="input" value={c.contactEmail} onChange={(e) => ch({ contactEmail: e.target.value })} /></Field></div>
      <div className={box}><h3 className="m-0 text-xl">2 · Qui s'inscrit ?</h3>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Mode"><button type="button" aria-pressed={c.participants} className={"min-h-11 rounded-full border-2 px-4 font-semibold " + (c.participants ? "border-ink bg-ink text-white" : "border-line bg-white")} onClick={() => ch({ participants: true })}>Plusieurs personnes possibles (famille)</button><button type="button" aria-pressed={!c.participants} className={"min-h-11 rounded-full border-2 px-4 font-semibold " + (!c.participants ? "border-ink bg-ink text-white" : "border-line bg-white")} onClick={() => ch({ participants: false })}>Une seule personne</button></div>
        {c.participants && <Field label="Nombre maximum de personnes par inscription" id="b-mp"><input id="b-mp" type="number" min={1} max={8} className="input" value={c.maxParticipants} onChange={(e) => ch({ maxParticipants: Number(e.target.value) })} /></Field>}
        <label className="flex items-center gap-2"><input type="checkbox" className="size-5" checked={c.askBirth} onChange={(e) => ch({ askBirth: e.target.checked })} /> Demander la date de naissance</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="size-5" checked={c.askAddress} onChange={(e) => ch({ askAddress: e.target.checked })} /> Demander l'adresse du contact</label></div>
      <div className={box}><h3 className="m-0 text-xl">3 · Formules et tarifs</h3><p className="m-0 text-sm text-muted">Facultatif : sans formule, le formulaire est une simple inscription sans choix ni prix. Prix à 0 € = « tarif à confirmer ».</p>
        <Field label="Question posée" id="b-ft"><input id="b-ft" className="input" value={c.formulasTitle} onChange={(e) => ch({ formulasTitle: e.target.value })} /></Field>
        <FormulasEditor formulas={c.formulas} onChange={(formulas) => ch({ formulas })} max={12} />
        {c.formulas.length > 0 && c.participants && <div className="grid gap-3 sm:grid-cols-2"><Field label="Réduction pour la 2e personne (%)" id="b-d2"><input id="b-d2" type="number" min={0} max={100} className="input" value={c.discounts[1]} onChange={(e) => ch({ discounts: [0, Number(e.target.value), c.discounts[2]] })} /></Field><Field label="Réduction à partir de la 3e (%)" id="b-d3"><input id="b-d3" type="number" min={0} max={100} className="input" value={c.discounts[2]} onChange={(e) => ch({ discounts: [0, c.discounts[1], Number(e.target.value)] })} /></Field></div>}</div>
      <div className={box}><h3 className="m-0 text-xl">4 · Questions pour chaque personne</h3><FieldsEditor fields={c.personFields} onChange={(personFields) => ch({ personFields })} max={15} empty="Aucune question pour le moment (niveau, taille de vêtement, allergies…)." /></div>
      <div className={box}><h3 className="m-0 text-xl">5 · Questions générales (posées une seule fois)</h3><FieldsEditor fields={c.globalFields} onChange={(globalFields) => ch({ globalFields })} max={10} empty="Aucune. Exemples : « Comment as-tu connu le stage ? », une information à lire…" /></div>
      <div className={box}><h3 className="m-0 text-xl">6 · Règlement et paiement</h3>
        <Field label="Modes de règlement proposés (un par ligne, vide = pas de question)" id="b-pay"><textarea id="b-pay" className="input min-h-24 py-2" value={c.payments.join("\n")} onChange={(e) => ch({ payments: e.target.value.split("\n").map((s) => s.slice(0, 60)) })} /></Field>
        <Field label="Règlement à accepter (vide = pas de case)" id="b-ru"><textarea id="b-ru" className="input min-h-24 py-2" value={c.rules} onChange={(e) => ch({ rules: e.target.value })} /></Field>
        <Field label="Comment le club garde les informations" id="b-po"><textarea id="b-po" className="input min-h-24 py-2" value={c.policy} onChange={(e) => ch({ policy: e.target.value })} /></Field>
        <label className="flex items-center gap-2"><input type="checkbox" className="size-5" checked={c.imageConsent} onChange={(e) => ch({ imageConsent: e.target.checked })} /> Proposer la case « photos autorisées »</label></div>
    </div>
  );
}

function LinkBox({ d, onSaved, onDeleted }: { d: { id: string; slug: string; config: FormConfig }; onSaved: (c: FormConfig) => void; onDeleted: () => void }) {
  const url = `${location.origin}/f/${d.slug}`; const [copied, setCopied] = useState(false); const [err, setErr] = useState("");
  async function toggle() { setErr(""); try { onSaved(await put<FormConfig>(`/forms/admin/${d.id}`, { data: { ...d.config, open: !d.config.open } })); } catch (e) { setErr((e as Error).message); } }
  async function remove() { if (window.confirm("Supprimer ce formulaire ET toutes ses réponses ? C'est définitif.")) { await del(`/forms/admin/${d.id}`); onDeleted(); } }
  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-2 rounded border-2 border-ink bg-white p-4"><b>Le lien de ce formulaire</b>
        <input readOnly aria-label="Lien du formulaire" className="input font-mono text-sm" value={url} onFocus={(e) => e.currentTarget.select()} />
        <div className="flex flex-wrap gap-2"><button className="btn-ink" onClick={() => navigator.clipboard?.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); })}>{copied ? "✔ Copié" : "Copier le lien"}</button><a className="btn-outline no-underline" href={`/f/${d.slug}`} target="_blank" rel="noopener">Voir le formulaire</a></div>
        <p className="m-0 text-sm text-muted">Mets ce lien sur le site du club, sur Facebook, dans un message… Le formulaire s'ouvre seul, sans compte.</p></div>
      <div className="grid gap-2 rounded border border-line bg-white p-4"><b>État : {d.config.open ? "🟢 ouvert" : "🔴 fermé"}</b><button className={d.config.open ? "btn-outline justify-self-start" : "btn-clay justify-self-start"} onClick={toggle}>{d.config.open ? "Fermer le formulaire" : "Ouvrir le formulaire"}</button><Err msg={err} /></div>
      <div className="grid gap-2 rounded border border-line bg-white p-4"><b>Supprimer</b><button className="btn-danger justify-self-start" onClick={remove}>Supprimer ce formulaire et ses réponses</button></div>
    </div>
  );
}
