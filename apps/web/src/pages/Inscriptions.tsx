import { ReactNode, useEffect, useMemo, useState } from "react";
import { del, get, patch, put } from "../api";
import { Empty, Err, Field, Page, PageHead, Skeleton, TabsBar } from "../components/ui";
import { PrintHost } from "../components/ProgressionViews";
import { download } from "../clubExport";
import { ageAt, euro, Formula, InscConfig, Line } from "../inscription";

// Espace du coach : inscriptions des adhérents (reçues, formules et tarifs, lien du formulaire, exports pour faire le planning des cours)
type Member = { firstName: string; lastName: string; birthDate: string; sex: string; isNew: boolean; licence: string; ranking: string; health: boolean; formulaId: string; variantId: string; slots: string[]; answers: Record<string, string> };
type Reg = { id: string; ref: string; createdAt: string; status: string; note: string; total: number; data: { contact: Record<string, string>; members: Member[]; lines: Line[]; season: string; payment: string; message: string; consent: { image: boolean } } };
const STATUS: [string, string, string][] = [["NEW", "Nouvelle", "#8a5a1a"], ["CONFIRMED", "Confirmée", "#1f5aa6"], ["PLACED", "Placée dans un cours", "#1f7a45"], ["CANCELLED", "Annulée", "#6b6455"]];
const SEX: Record<string, string> = { F: "Fille / femme", M: "Garçon / homme", "": "" };
const cell = (v: string | number) => { let s = String(v ?? "").replace(/\r?\n/g, " "); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
const csv = (head: string[], rows: (string | number)[][]) => "\ufeff" + [head, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
const dmy = (iso: string) => iso ? iso.split("-").reverse().join("/") : "";
const today = () => new Date().toISOString().slice(0, 10);

export default function InscriptionsPage() {
  const [tab, setTab] = useState("recues");
  const [cfg, setCfg] = useState<InscConfig | null>(null); const [regs, setRegs] = useState<Reg[]>([]); const [err, setErr] = useState("");
  const load = () => get<{ config: InscConfig; registrations: Reg[] }>("/inscriptions/admin").then((r) => { setCfg(r.config); setRegs(r.registrations); }).catch((e) => setErr((e as Error).message));
  useEffect(() => { load(); }, []);
  if (!cfg) return err ? <Page><Err msg={err} /></Page> : <Skeleton />;
  const news = regs.filter((r) => r.status === "NEW").length;
  return (
    <>
      <PageHead eyebrow="Adhérents" title="Inscriptions" />
      <TabsBar label="Inscriptions" active={tab} onChange={setTab} tabs={[["recues", "Reçues", news], ["formules", "Formules et tarifs"], ["lien", "Lien du formulaire"]]} />
      <Page>
        <Err msg={err} />
        {tab === "recues" && <Received cfg={cfg} regs={regs} reload={load} />}
        {tab === "formules" && <Editor cfg={cfg} onSaved={(c) => { setCfg(c); }} />}
        {tab === "lien" && <LinkTab cfg={cfg} onSaved={setCfg} />}
      </Page>
    </>
  );
}

// ───── Reçues + exports
function Received({ cfg, regs, reload }: { cfg: InscConfig; regs: Reg[]; reload: () => void }) {
  const [filter, setFilter] = useState("ALL"); const [print, setPrint] = useState<ReactNode[] | null>(null); const [msg, setMsg] = useState("");
  const fo = (id: string) => cfg.formulas.find((f) => f.id === id);
  const active = regs.filter((r) => r.status !== "CANCELLED");
  const rows = useMemo(() => active.flatMap((r) => r.data.members.map((m, i) => ({ r, m, line: r.data.lines[i] }))), [regs]); // eslint-disable-line react-hooks/exhaustive-deps
  const slotText = (m: Member) => m.slots.map((s) => fo(m.formulaId)?.slots.find((x) => x.id === s)?.label ?? s).join(" + ");
  const vText = (m: Member) => fo(m.formulaId)?.variants.find((v) => v.id === m.variantId)?.label ?? "";

  const exportList = () => download(`adherents-${today()}.csv`, "text/csv", csv(
    ["Référence", "Date d'inscription", "Statut", "Nom", "Prénom", "Naissance", "Âge", "Sexe", "Nouveau", "Licence", "Classement / niveau", "Formule", "Option", "Créneaux", "Tarif de base", "Réduction %", "Tarif à payer", "Certificat / santé", ...cfg.questions.map((q) => q.label), "Contact : nom", "Contact : e-mail", "Contact : téléphone", "Adresse", "Code postal", "Ville", "Paiement", "Photos autorisées", "Message", "Note du club"],
    rows.map(({ r, m, line }) => { const c = r.data.contact; return [r.ref, dmy(r.createdAt.slice(0, 10)), STATUS.find((s) => s[0] === r.status)?.[1] ?? r.status, m.lastName, m.firstName, dmy(m.birthDate), ageAt(m.birthDate), SEX[m.sex] ?? "", m.isNew ? "oui" : "non", m.licence, m.ranking, fo(m.formulaId)?.name ?? "", vText(m), slotText(m), line?.base ?? 0, line?.percent ?? 0, line?.final ?? 0, m.health ? "oui" : "non", ...cfg.questions.map((q) => m.answers[q.id] ?? ""), `${c.firstName} ${c.lastName}`, c.email, c.phone, c.address, c.postalCode, c.city, r.data.payment, r.data.consent.image ? "oui" : "non", r.data.message, r.note]; })));
  // Une ligne par adhérent ET par créneau, rangée par formule puis créneau : on filtre ou on trie dans Excel pour placer les gens dans les cours
  const exportSlots = () => {
    const out: (string | number)[][] = [];
    for (const f of cfg.formulas) for (const s of f.slots.length ? f.slots : [{ id: "", label: "(sans créneau)" }]) for (const { r, m } of rows) if (m.formulaId === f.id && (s.id === "" ? m.slots.length === 0 : m.slots.includes(s.id))) out.push([f.name, s.label, m.lastName, m.firstName, ageAt(m.birthDate), dmy(m.birthDate), m.ranking, m.licence, vText(m), r.data.contact.phone, r.data.contact.email, r.ref]);
    download(`planning-par-creneau-${today()}.csv`, "text/csv", csv(["Formule", "Créneau", "Nom", "Prénom", "Âge", "Naissance", "Classement / niveau", "Licence", "Option", "Téléphone du contact", "E-mail du contact", "Référence"], out));
  };
  const printSlots = () => {
    const pages: ReactNode[] = [];
    for (const f of cfg.formulas) { const slots = f.slots.length ? f.slots : [{ id: "", label: "Tous" }]; const blocks = slots.map((s) => ({ s, people: rows.filter(({ m }) => m.formulaId === f.id && (s.id === "" ? true : m.slots.includes(s.id))).sort((a, b) => a.m.birthDate.localeCompare(b.m.birthDate)) })).filter((b) => b.people.length);
      if (!blocks.length) continue;
      pages.push(<div key={f.id} style={{ width: "210mm", minHeight: "297mm", padding: "14mm", boxSizing: "border-box", background: "#fff", color: "#17140f", fontFamily: "DM Sans, sans-serif", pageBreakAfter: "always" }}>
        <div style={{ fontSize: 12, letterSpacing: 1, color: "#8a6a2a" }}>{cfg.season.toUpperCase()} · TENNIS CLUB HOUDAN</div>
        <h1 style={{ fontFamily: "Cormorant Garamond, serif", fontSize: 30, margin: "4px 0 14px" }}>{f.name}</h1>
        {blocks.map(({ s, people }) => <div key={s.id} style={{ marginBottom: 14 }}><h2 style={{ fontSize: 16, margin: "0 0 4px", borderBottom: "2px solid #17140f" }}>{s.label} <span style={{ fontWeight: 400, fontSize: 13 }}>· {people.length} inscrit{people.length > 1 ? "s" : ""}</span></h2>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}><tbody>{people.map(({ r, m }, i) => <tr key={i} style={{ borderBottom: "1px solid #ddd" }}><td style={{ padding: "3px 4px" }}><b>{m.lastName.toUpperCase()}</b> {m.firstName}</td><td style={{ width: 40 }}>{ageAt(m.birthDate)} ans</td><td style={{ width: 90 }}>{m.ranking}</td><td style={{ width: 120 }}>{vText(m)}</td><td style={{ width: 110 }}>{r.data.contact.phone}</td></tr>)}</tbody></table></div>)}
      </div>); }
    if (!pages.length) { setMsg("Aucune inscription à imprimer pour le moment."); return; } setMsg(""); setPrint(pages);
  };
  async function setStatus(r: Reg, status: string) { await patch(`/inscriptions/admin/${r.id}`, { status }); reload(); }
  async function saveNote(r: Reg, note: string) { if (note !== r.note) { await patch(`/inscriptions/admin/${r.id}`, { note }); reload(); } }
  async function remove(r: Reg) { if (window.confirm(`Supprimer définitivement l'inscription ${r.ref} (${r.data.contact.lastName}) ?`)) { await del(`/inscriptions/admin/${r.id}`); reload(); } }
  const shown = regs.filter((r) => filter === "ALL" || r.status === filter);
  return (
    <section className="grid gap-4">
      <div className="grid gap-2 rounded border-2 border-ink bg-white p-3">
        <b>📤 Pour faire ton planning de cours</b>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ink" onClick={exportSlots} disabled={!rows.length}>Planning par créneau (Excel)</button>
          <button className="btn-outline" onClick={printSlots} disabled={!rows.length}>Listes par créneau à imprimer / PDF</button>
          <button className="btn-outline" onClick={exportList} disabled={!rows.length}>Tous les adhérents (Excel)</button>
        </div>
        <p className="m-0 text-sm text-muted">Les inscriptions annulées ne sont pas comptées. Les fichiers .csv s'ouvrent dans Excel ou Google Sheets. Tout est fabriqué dans ton navigateur.</p>
        {msg && <p role="status" className="m-0 font-semibold">{msg}</p>}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer">
        {[["ALL", "Toutes", regs.length] as const, ...STATUS.map(([k, l]) => [k, l, regs.filter((r) => r.status === k).length] as const)].map(([k, l, n]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={"min-h-10 rounded-full border-2 px-3 text-sm font-semibold " + (filter === k ? "border-ink bg-ink text-white" : "border-line bg-white")}>{l} ({n})</button>)}
      </div>
      {!shown.length && <Empty>Aucune inscription pour le moment. Une fois le formulaire ouvert, elles arrivent ici.</Empty>}
      {shown.map((r) => { const c = r.data.contact; const col = STATUS.find((s) => s[0] === r.status)?.[2] ?? "#6b6455"; return (
        <article key={r.id} className="grid gap-2 rounded border border-line bg-white p-4" style={{ borderLeft: `6px solid ${col}` }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-lg">{c.lastName.toUpperCase()} {c.firstName}</b><span className="text-sm text-muted">N° {r.ref} · reçue le {dmy(r.createdAt.slice(0, 10))}{r.total > 0 && <> · <b>{euro(r.total)}</b></>}</span></div>
          <p className="m-0 text-sm"><a href={`mailto:${c.email}`}>{c.email}</a> · <a href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}>{c.phone}</a>{c.city && ` · ${c.postalCode} ${c.city}`}{r.data.payment && ` · règlement : ${r.data.payment}`}</p>
          <ul className="m-0 grid gap-1 p-0" style={{ listStyle: "none" }}>{r.data.members.map((m, i) => <li key={i} className="text-sm"><b>{m.firstName} {m.lastName}</b> ({ageAt(m.birthDate)} ans{m.isNew ? ", nouveau" : ""}) · {fo(m.formulaId)?.name ?? m.formulaId} · {vText(m)}{m.slots.length > 0 && <> · <b>{slotText(m)}</b></>}{r.data.lines[i]?.base > 0 && <span className="text-muted"> · {euro(r.data.lines[i].final)}{r.data.lines[i].percent ? ` (−${r.data.lines[i].percent} %)` : ""}</span>}{m.ranking && ` · ${m.ranking}`}{m.licence && ` · licence ${m.licence}`}{cfg.questions.map((q) => m.answers[q.id] ? ` · ${q.label} : ${m.answers[q.id]}` : "").join("")}</li>)}</ul>
          {r.data.message && <p className="m-0 text-sm italic">« {r.data.message} »</p>}
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Statut" id={`st-${r.id}`}><select id={`st-${r.id}`} className="input" value={r.status} onChange={(e) => setStatus(r, e.target.value)}>{STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <div className="grid min-w-[12rem] flex-1"><Field label="Note du club (privée)" id={`nt-${r.id}`}><input id={`nt-${r.id}`} className="input" defaultValue={r.note} maxLength={500} onBlur={(e) => saveNote(r, e.target.value)} /></Field></div>
            <button className="btn-danger btn-sm" onClick={() => remove(r)}>Supprimer</button>
          </div>
        </article>); })}
      <PrintHost pages={print} onDone={() => setPrint(null)} />
    </section>
  );
}

// ───── Formules et tarifs
function Editor({ cfg, onSaved }: { cfg: InscConfig; onSaved: (c: InscConfig) => void }) {
  const [c, setC] = useState<InscConfig>(cfg); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [dirty, setDirty] = useState(false);
  const ch = (p: Partial<InscConfig>) => { setC((x) => ({ ...x, ...p })); setDirty(true); };
  const chF = (i: number, p: Partial<Formula>) => ch({ formulas: c.formulas.map((f, k) => (k === i ? { ...f, ...p } : f)) });
  const newId = (pre: string) => pre + Math.random().toString(36).slice(2, 7);
  async function save() { setMsg(null); try { const r = await put<InscConfig>("/inscriptions/admin/config", { data: c }); setC(r); onSaved(r); setDirty(false); setMsg({ ok: true, t: "Enregistré." }); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); } }
  return (
    <section className="grid max-w-4xl gap-5">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-chalk py-2"><button className="btn-ink" disabled={!dirty} onClick={save}>Enregistrer</button>{dirty && <span className="text-sm font-semibold text-[#8a6200]">● Pas encore enregistré</span>}{msg && <span role="status" className={"font-semibold " + (msg.ok ? "text-ok" : "text-bad")}>{msg.t}</span>}</div>
      <div className="grid gap-3 rounded border border-line bg-white p-4">
        <h2 className="m-0 text-xl">Le formulaire</h2>
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-5" checked={c.open} onChange={(e) => ch({ open: e.target.checked })} /> Les inscriptions sont ouvertes</label>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Saison" id="e-season"><input id="e-season" className="input" value={c.season} onChange={(e) => ch({ season: e.target.value })} /></Field><Field label="E-mail du club (affiché aux familles)" id="e-mail"><input id="e-mail" className="input" value={c.contactEmail} onChange={(e) => ch({ contactEmail: e.target.value })} /></Field></div>
        <Field label="Texte d'accueil" id="e-intro"><textarea id="e-intro" className="input min-h-24 py-2" value={c.intro} onChange={(e) => ch({ intro: e.target.value })} /></Field>
        <Field label="Règlement du club (lu avant d'accepter ; vide = pas affiché)" id="e-rules"><textarea id="e-rules" className="input min-h-24 py-2" value={c.rules} onChange={(e) => ch({ rules: e.target.value })} /></Field>
        <Field label="Comment le club garde les informations" id="e-pol"><textarea id="e-pol" className="input min-h-24 py-2" value={c.policy} onChange={(e) => ch({ policy: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Réduction famille : 2e personne (%)" id="e-d2"><input id="e-d2" type="number" min={0} max={100} className="input" value={c.discounts[1]} onChange={(e) => ch({ discounts: [0, Number(e.target.value), c.discounts[2]] })} /></Field><Field label="Réduction famille : 3e personne et suivantes (%)" id="e-d3"><input id="e-d3" type="number" min={0} max={100} className="input" value={c.discounts[2]} onChange={(e) => ch({ discounts: [0, c.discounts[1], Number(e.target.value)] })} /></Field></div>
        <Field label="Modes de règlement proposés (un par ligne)" id="e-pay"><textarea id="e-pay" className="input min-h-24 py-2" value={c.payments.join("\n")} onChange={(e) => ch({ payments: e.target.value.split("\n").map((s) => s.slice(0, 60)) })} /></Field>
        <div className="grid gap-2"><b className="text-sm">Questions en plus, posées pour chaque personne (taille de vêtement, allergies, école…)</b>
          {c.questions.map((q, i) => <div key={q.id} className="flex flex-wrap items-center gap-2"><input aria-label={`Question ${i + 1}`} className="input min-w-[12rem] flex-1" value={q.label} onChange={(e) => ch({ questions: c.questions.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} /><label className="flex items-center gap-1 text-sm"><input type="checkbox" className="size-5" checked={q.required} onChange={(e) => ch({ questions: c.questions.map((x, k) => (k === i ? { ...x, required: e.target.checked } : x)) })} /> obligatoire</label><button className="btn-outline btn-sm" onClick={() => ch({ questions: c.questions.filter((_, k) => k !== i) })}>Retirer</button></div>)}
          {c.questions.length < 8 && <button className="btn-outline btn-sm justify-self-start" onClick={() => ch({ questions: [...c.questions, { id: newId("q"), label: "", required: false }] })}>＋ Ajouter une question</button>}
        </div>
      </div>

      <h2 className="m-0 text-xl">Les formules et leurs tarifs</h2>
      <p className="m-0 text-sm text-muted">Écris le prix de chaque option (en euros, sans centimes). Une option à 0 € s'affiche « tarif à confirmer ». « Créneaux à choisir » = combien de jours / horaires la personne doit cocher.</p>
      {c.formulas.map((f, i) => (
        <div key={f.id} className="grid gap-3 rounded border-2 border-line bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem_6rem]"><Field label="Nom de la formule" id={`f${i}-n`}><input id={`f${i}-n`} className="input" value={f.name} onChange={(e) => chF(i, { name: e.target.value })} /></Field><Field label="Âge min" id={`f${i}-a`}><input id={`f${i}-a`} type="number" min={0} className="input" value={f.ageMin} onChange={(e) => chF(i, { ageMin: Number(e.target.value) })} /></Field><Field label="Âge max" id={`f${i}-b`}><input id={`f${i}-b`} type="number" min={0} className="input" value={f.ageMax} onChange={(e) => chF(i, { ageMax: Number(e.target.value) })} /></Field></div>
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
      {c.formulas.length < 20 && <button className="btn-outline justify-self-start" onClick={() => ch({ formulas: [...c.formulas, { id: newId("f"), name: "Nouvelle formule", desc: "", ageMin: 0, ageMax: 120, variants: [{ id: newId("v"), label: "Adhésion", price: 0, count: 0 }], slots: [], slotsHelp: "" }] })}>＋ Ajouter une formule</button>}
      <p className="m-0 text-xs text-muted">Pense à enregistrer après chaque changement : les familles voient tout de suite la nouvelle version.</p>
    </section>
  );
}

// ───── Lien
function LinkTab({ cfg, onSaved }: { cfg: InscConfig; onSaved: (c: InscConfig) => void }) {
  const url = `${location.origin}/inscription`; const [copied, setCopied] = useState(false); const [err, setErr] = useState("");
  async function toggle() { setErr(""); try { onSaved(await put<InscConfig>("/inscriptions/admin/config", { data: { ...cfg, open: !cfg.open } })); } catch (e) { setErr((e as Error).message); } }
  return (
    <section className="grid max-w-3xl gap-4">
      <div className="grid gap-2 rounded border-2 border-ink bg-white p-4"><b>Le lien du formulaire</b>
        <input readOnly aria-label="Lien du formulaire" className="input font-mono text-sm" value={url} onFocus={(e) => e.currentTarget.select()} />
        <div className="flex flex-wrap gap-2"><button className="btn-ink" onClick={() => navigator.clipboard?.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); })}>{copied ? "✔ Copié" : "Copier le lien"}</button><a className="btn-outline no-underline" href="/inscription" target="_blank" rel="noopener">Voir le formulaire</a></div>
        <p className="m-0 text-sm text-muted">Sur le site internet du club, ajoute un bouton ou un texte « S'inscrire » qui pointe vers ce lien. Il ne faut pas l'afficher « dans » la page (le formulaire doit s'ouvrir seul, c'est plus sûr).</p>
      </div>
      <div className="grid gap-2 rounded border border-line bg-white p-4"><b>État : {cfg.open ? "🟢 ouvert" : "🔴 fermé"}</b><p className="m-0 text-sm text-muted">{cfg.open ? "Les familles peuvent s'inscrire." : "Le lien affiche « les inscriptions ne sont pas ouvertes »."}</p><button className={cfg.open ? "btn-outline justify-self-start" : "btn-clay justify-self-start"} onClick={toggle}>{cfg.open ? "Fermer les inscriptions" : "Ouvrir les inscriptions"}</button><Err msg={err} /></div>
      <p className="m-0 text-sm text-muted">Les informations des familles (noms, dates de naissance, contacts, dont des enfants) ne sont lisibles que par toi et sont effacées 18 mois après l'inscription.</p>
    </section>
  );
}
