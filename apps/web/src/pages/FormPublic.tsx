import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { get, post } from "../api";
import { FieldInput } from "../components/FieldInput";
import { Err, Field, Notice, Page, PageHead, Skeleton } from "../components/ui";
import { ageAt, euro, FormConfig, Line, priceLines, totalOf } from "../inscription";

// Formulaire libre du club (stage, animation…) : public, sans compte. Tout vient de la configuration réglée par le coach.
type P = { key: number; firstName: string; lastName: string; birthDate: string; formulaId: string; variantId: string; slots: string[]; answers: Record<string, string | string[]> };
let seq = 1;
const blank = (lastName = ""): P => ({ key: seq++, firstName: "", lastName, birthDate: "", formulaId: "", variantId: "", slots: [], answers: {} });
const flat = (a: Record<string, string | string[]>) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v]));

export default function FormPublic() {
  const { slug = "" } = useParams();
  const [info, setInfo] = useState<{ config: FormConfig; closed: string } | null>(null); const [missing, setMissing] = useState(false);
  const [people, setPeople] = useState<P[]>([blank()]);
  const [contact, setContact] = useState({ firstName: "", lastName: "", email: "", phone: "", address: "" });
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [payment, setPayment] = useState(""); const [message, setMessage] = useState(""); const [rules, setRules] = useState(false); const [policy, setPolicy] = useState(false); const [image, setImage] = useState(false); const [trap, setTrap] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; total: number; lines: Line[]; thanks: string } | null>(null);
  useEffect(() => { get<{ config: FormConfig; closed: string }>(`/forms/public/${encodeURIComponent(slug)}`).then(setInfo).catch(() => setMissing(true)); }, [slug]);
  const cfg = info?.config;
  const lines = useMemo(() => (cfg?.formulas.length ? priceLines({ discounts: cfg.discounts, formulas: cfg.formulas } as never, people) : []), [cfg, people]);
  if (missing) return <Notice eyebrow="Formulaire" title="Formulaire introuvable">Ce lien n'est pas correct ou le formulaire a été supprimé.</Notice>;
  if (!info || !cfg) return <Skeleton />;
  const setP = (key: number, patch: Partial<P>) => setPeople((l) => l.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const total = totalOf(lines.filter((l) => l.variantId));
  const noPrice = !cfg.formulas.length || cfg.formulas.every((f) => f.variants.every((v) => v.price === 0));

  async function send(e: FormEvent) {
    e.preventDefault(); setErr(""); const c = cfg!;
    for (const [i, p] of people.entries()) {
      const who = c.participants ? `Personne ${i + 1} : ` : "";
      if (c.participants && (!p.firstName.trim() || !p.lastName.trim())) { setErr(`${who}écris le prénom et le nom.`); return; }
      if (c.askBirth && !p.birthDate) { setErr(`${who}écris la date de naissance.`); return; }
      if (c.formulas.length) { const f = c.formulas.find((x) => x.id === p.formulaId), v = f?.variants.find((x) => x.id === p.variantId); if (!f || !v) { setErr(`${who}choisis une formule.`); return; } if (p.slots.length !== v.count) { setErr(`${who}choisis ${v.count} créneau${v.count > 1 ? "x" : ""}.`); return; } }
    }
    setBusy(true);
    try {
      const r = await post<{ ref: string; total: number; lines: Line[]; thanks: string }>(`/forms/public/${encodeURIComponent(slug)}`, { data: { contact, people: c.participants ? people.map(({ key: _k, ...p }) => ({ ...p, answers: flat(p.answers) })) : undefined, answers: flat(answers), ...(c.participants ? {} : { people: [{ ...people[0], answers: flat(people[0].answers) }] }), payment, message, consent: { rules, policy, image }, website: trap } });
      setDone({ ...r, thanks: r.thanks || c.thanks }); window.scrollTo({ top: 0 });
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }

  const head = <PageHead eyebrow="Tennis Club Houdan" title={cfg.title} />;
  if (info.closed) return <>{head}<Page><p className="m-0 max-w-2xl text-lg">{info.closed}{cfg.contactEmail ? <> Une question ? <b>{cfg.contactEmail}</b></> : ""}</p></Page></>;
  if (done) return <>{head}<Page><div className="grid max-w-2xl gap-3"><p className="m-0 whitespace-pre-line text-lg">{done.thanks}</p><p className="m-0">Ton numéro : <b className="rounded bg-champagne-soft px-2 py-0.5 font-mono">{done.ref}</b></p>{done.total > 0 && <p className="m-0 text-xl">Total : <b>{euro(done.total)}</b></p>}{cfg.contactEmail && <p className="m-0 text-sm text-muted">Une erreur ? Écris à <b>{cfg.contactEmail}</b> avec ton numéro.</p>}</div></Page></>;

  const personBlock = (p: P, i: number) => {
    const age = p.birthDate ? ageAt(p.birthDate) : null;
    const formula = cfg.formulas.find((f) => f.id === p.formulaId), variant = formula?.variants.find((v) => v.id === p.variantId);
    const toggle = (id: string) => { if (!variant) return; if (p.slots.includes(id)) setP(p.key, { slots: p.slots.filter((s) => s !== id) }); else if (p.slots.length < variant.count) setP(p.key, { slots: [...p.slots, id] }); else if (variant.count === 1) setP(p.key, { slots: [id] }); };
    return (
      <fieldset key={p.key} className="grid gap-3 rounded border border-line bg-white p-4">
        {cfg.participants && <legend className="flex items-center gap-3 px-1 font-serif text-lg">Personne {i + 1}{people.length > 1 && <button type="button" className="btn-outline btn-sm" onClick={() => setPeople((l) => l.filter((x) => x.key !== p.key))}>Retirer</button>}</legend>}
        {cfg.participants && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prénom *" id={`f${p.key}-fn`}><input id={`f${p.key}-fn`} className="input" value={p.firstName} onChange={(e) => setP(p.key, { firstName: e.target.value })} /></Field>
          <Field label="Nom *" id={`f${p.key}-ln`}><input id={`f${p.key}-ln`} className="input" value={p.lastName} onChange={(e) => setP(p.key, { lastName: e.target.value })} /></Field>
          {cfg.askBirth && <Field label="Date de naissance *" id={`f${p.key}-bd`}><input id={`f${p.key}-bd`} type="date" className="input" value={p.birthDate} onChange={(e) => setP(p.key, { birthDate: e.target.value })} /></Field>}
        </div>}
        {!cfg.participants && cfg.askBirth && <Field label="Date de naissance *" id={`f${p.key}-bd`}><input id={`f${p.key}-bd`} type="date" className="input" value={p.birthDate} onChange={(e) => setP(p.key, { birthDate: e.target.value })} /></Field>}
        {cfg.formulas.length > 0 && <div className="grid gap-2" role="radiogroup" aria-label="Formule"><b className="text-sm">{cfg.formulasTitle} *</b>
          {cfg.formulas.map((f) => { const on = p.formulaId === f.id; const pr = f.variants.map((v) => v.price).filter((x) => x > 0); const out = age !== null && (age < f.ageMin || age > f.ageMax) && (f.ageMin > 0 || f.ageMax < 120); return (
            <label key={f.id} className={"flex cursor-pointer items-start gap-3 rounded border-2 p-3 " + (on ? "border-ink bg-champagne-soft" : "border-line bg-paper")}><input type="radio" name={`ff${p.key}`} className="mt-1 size-5" checked={on} onChange={() => setP(p.key, { formulaId: f.id, variantId: f.variants.length === 1 ? f.variants[0].id : "", slots: [] })} />
              <span className="grid gap-0.5"><b>{f.name}{pr.length > 0 && <span className="ml-2 font-normal text-muted">à partir de {euro(Math.min(...pr))}</span>}</b>{f.desc && <span className="text-sm text-muted">{f.desc}</span>}{out && <span className="text-sm font-semibold text-[#8a5a1a]">Prévu pour les {f.ageMin} à {f.ageMax} ans : le club vérifiera.</span>}</span></label>); })}</div>}
        {formula && formula.variants.length > 1 && <div className="grid gap-2" role="radiogroup" aria-label="Option"><b className="text-sm">Quelle option ? *</b>{formula.variants.map((v) => <label key={v.id} className={"flex cursor-pointer items-center gap-3 rounded border-2 p-2.5 " + (p.variantId === v.id ? "border-ink bg-champagne-soft" : "border-line bg-paper")}><input type="radio" name={`fv${p.key}`} className="size-5" checked={p.variantId === v.id} onChange={() => setP(p.key, { variantId: v.id, slots: p.slots.slice(0, v.count) })} /><span>{v.label}{v.price > 0 && <b className="ml-2">{euro(v.price)}</b>}</span></label>)}</div>}
        {formula && variant && variant.count > 0 && <div className="grid gap-2"><b className="text-sm">{formula.slotsHelp || "Choisis les créneaux"} ({p.slots.length} sur {variant.count}) *</b><div className="flex flex-wrap gap-2">{formula.slots.map((s) => { const on = p.slots.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => toggle(s.id)} className={"min-h-11 rounded-full border-2 px-4 text-sm font-semibold " + (on ? "border-ink bg-ink text-white" : "border-line bg-white")}>{on ? "✔ " : ""}{s.label}</button>; })}</div></div>}
        {cfg.personFields.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{cfg.personFields.map((q) => <FieldInput key={q.id} f={q} id={`f${p.key}-${q.id}`} value={p.answers[q.id]} onChange={(v) => setP(p.key, { answers: { ...p.answers, [q.id]: v } })} />)}</div>}
        {lines[i] && variant && lines[i].base > 0 && <p className="m-0 text-right text-sm">{lines[i].percent ? <>Tarif {euro(lines[i].base)} − {lines[i].percent} % = </> : "Tarif : "}<b>{euro(lines[i].final)}</b></p>}
      </fieldset>);
  };

  return (
    <>
      {head}
      <Page>
        <form onSubmit={send} className="grid max-w-3xl gap-6" noValidate>
          {cfg.intro && <p className="m-0 whitespace-pre-line text-lg">{cfg.intro}</p>}
          <section className="grid gap-3"><h2 className="m-0 text-xl">1 · Qui contacter ?</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Prénom *" id="c-fn"><input id="c-fn" className="input" autoComplete="given-name" value={contact.firstName} onChange={(e) => setContact({ ...contact, firstName: e.target.value })} /></Field>
              <Field label="Nom *" id="c-ln"><input id="c-ln" className="input" autoComplete="family-name" value={contact.lastName} onChange={(e) => setContact({ ...contact, lastName: e.target.value })} /></Field>
              <Field label="E-mail *" id="c-em"><input id="c-em" type="email" className="input" autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} /></Field>
              <Field label="Téléphone *" id="c-ph"><input id="c-ph" type="tel" className="input" autoComplete="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></Field>
              {cfg.askAddress && <div className="sm:col-span-2"><Field label="Adresse" id="c-ad"><input id="c-ad" className="input" autoComplete="street-address" value={contact.address} onChange={(e) => setContact({ ...contact, address: e.target.value })} /></Field></div>}
            </div></section>
          <section className="grid gap-4"><h2 className="m-0 text-xl">2 · {cfg.participants ? "Qui s'inscrit ?" : "Ton inscription"}</h2>
            {people.map((p, i) => personBlock(p, i))}
            {cfg.participants && people.length < cfg.maxParticipants && <button type="button" className="btn-outline justify-self-start" onClick={() => setPeople((l) => [...l, blank(l[0]?.lastName)])}>＋ Ajouter une autre personne</button>}
            {cfg.formulas.length > 0 && cfg.discounts[1] > 0 && <p className="m-0 text-sm text-muted">Réduction : {cfg.discounts[1]} % pour la 2e personne{cfg.discounts[2] > 0 ? `, ${cfg.discounts[2]} % à partir de la 3e` : ""}.</p>}
          </section>
          {cfg.globalFields.length > 0 && <section className="grid gap-3"><h2 className="m-0 text-xl">3 · Autres informations</h2><div className="grid gap-3 sm:grid-cols-2">{cfg.globalFields.map((q) => <FieldInput key={q.id} f={q} id={`g-${q.id}`} value={answers[q.id]} onChange={(v) => setAnswers({ ...answers, [q.id]: v })} />)}</div></section>}
          <section className="grid gap-3 rounded border-2 border-ink bg-white p-4" aria-label="Pour finir">
            <h2 className="m-0 text-xl">{cfg.globalFields.length ? "4" : "3"} · Pour finir</h2>
            {cfg.formulas.length > 0 && <>{people.map((p, i) => { const f = cfg.formulas.find((x) => x.id === p.formulaId), v = f?.variants.find((x) => x.id === p.variantId); return <p key={p.key} className="m-0 flex flex-wrap justify-between gap-2 border-b border-line pb-1.5 text-sm"><span><b>{p.firstName || `Personne ${i + 1}`}</b> · {v ? `${f?.name} · ${v.label}` : <i className="text-muted">formule à choisir</i>}</span><span>{v && lines[i].base > 0 ? <b>{euro(lines[i].final)}</b> : v ? <i className="text-muted">tarif à confirmer</i> : null}</span></p>; })}<p className="m-0 text-xl">{noPrice ? "Le club te confirmera le tarif." : <>Total : <b>{euro(total)}</b></>}</p></>}
            {cfg.payments.length > 0 && <Field label="Comment penses-tu régler ?" id="pay"><select id="pay" className="input" value={payment} onChange={(e) => setPayment(e.target.value)}><option value="">— Choisir —</option>{cfg.payments.map((x) => <option key={x}>{x}</option>)}</select></Field>}
            <Field label="Un message pour le club (facultatif)" id="msg"><textarea id="msg" className="input min-h-20 py-2" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
            <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}><label>Ne pas remplir<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
            {cfg.rules && <details className="rounded border border-line bg-paper p-2 text-sm"><summary className="cursor-pointer font-semibold">Lire le règlement</summary><p className="m-0 mt-2 whitespace-pre-line">{cfg.rules}</p></details>}
            {cfg.rules && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-5" checked={rules} onChange={(e) => setRules(e.target.checked)} /><span>J'accepte le règlement. *</span></label>}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-5" checked={policy} onChange={(e) => setPolicy(e.target.checked)} /><span>J'ai lu comment le club garde mes informations. *</span></label>
            <details className="rounded border border-line bg-paper p-2 text-sm"><summary className="cursor-pointer font-semibold">Comment le club garde mes informations</summary><p className="m-0 mt-2 whitespace-pre-line">{cfg.policy}</p></details>
            {cfg.imageConsent && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-5" checked={image} onChange={(e) => setImage(e.target.checked)} /><span>J'autorise le club à publier des photos des inscrits (facultatif).</span></label>}
            <Err msg={err} />
            <button className="btn-clay justify-self-start" disabled={busy || !policy || (!!cfg.rules && !rules)}>{busy ? "Envoi…" : "✔ Envoyer mon inscription"}</button>
          </section>
        </form>
      </Page>
    </>
  );
}
