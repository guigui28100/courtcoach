import { FormEvent, useEffect, useMemo, useState } from "react";
import { get, post } from "../api";
import { Err, Field, PageHead, Page, Skeleton } from "../components/ui";
import { ageAt, catLabel, catOf, CLASSES, eligible, euro, Formula, InscConfig, Line, MAX_MEMBERS, priceLines, totalOf } from "../inscription";

// Formulaire d'inscription des adhérents (public, sans compte) : un panier où l'on ajoute chaque personne de la famille.
type M = { key: number; firstName: string; lastName: string; parentName: string; email: string; phone: string; address: string; postalCode: string; city: string; birthDate: string; classe: string; sex: string; isNew: boolean; licence: string; ranking: string; health: boolean; formulaId: string; variantId: string; slots: string[]; answers: Record<string, string> };
let seq = 1;
const blank = (lastName = ""): M => ({ key: seq++, firstName: "", lastName, parentName: "", email: "", phone: "", address: "", postalCode: "", city: "", birthDate: "", classe: "", sex: "", isNew: true, licence: "", ranking: "", health: false, formulaId: "", variantId: "", slots: [], answers: {} });
const fromPrice = (f: Formula) => { const p = f.variants.map((v) => v.price).filter((x) => x > 0); return p.length ? Math.min(...p) : 0; };

export default function Inscription() {
  const [cfg, setCfg] = useState<InscConfig | null>(null);
  const [err, setErr] = useState("");
  const [members, setMembers] = useState<M[]>([blank()]);
  const [payment, setPayment] = useState(""); const [message, setMessage] = useState("");
  const [rules, setRules] = useState(false); const [policy, setPolicy] = useState(false); const [image, setImage] = useState(false); const [trap, setTrap] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; total: number; lines: Line[]; snapshot: M[] } | null>(null);
  useEffect(() => { get<InscConfig>("/inscriptions/config").then(setCfg).catch((e) => setErr((e as Error).message)); }, []);

  const lines = useMemo(() => (cfg ? priceLines(cfg, members.map((m) => ({ formulaId: m.formulaId, variantId: m.variantId }))) : []), [cfg, members]);
  if (!cfg) return err ? <Page><Err msg={err} /></Page> : <Skeleton />;
  const set = (key: number, patch: Partial<M>) => setMembers((l) => l.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  const total = totalOf(lines.filter((_, i) => members[i].variantId));
  const noPrices = cfg.formulas.every((f) => f.variants.every((v) => v.price === 0));

  async function send(e: FormEvent) {
    e.preventDefault(); setErr("");
    for (const [i, m] of members.entries()) {
      const f = cfg!.formulas.find((x) => x.id === m.formulaId); const v = f?.variants.find((x) => x.id === m.variantId);
      if (!m.firstName.trim() || !m.lastName.trim() || !m.birthDate) { setErr(`Personne ${i + 1} : écris le prénom, le nom et la date de naissance.`); return; }
      if (m.birthDate && ageAt(m.birthDate) < 18 && !m.parentName.trim()) { setErr(`Personne ${i + 1} : écris le nom et le prénom du parent.`); return; }
      if (!m.email.trim() || !m.phone.trim()) { setErr(`Personne ${i + 1} : écris l'e-mail et le téléphone.`); return; }
      if (!m.address.trim() || !m.postalCode.trim() || !m.city.trim()) { setErr(`Personne ${i + 1} : écris l'adresse postale complète (rue, code postal et ville).`); return; }
      if (!m.classe) { setErr(`Personne ${i + 1} : choisis la classe ou la situation.`); return; }
      if (!f || !v) { setErr(`Personne ${i + 1} : choisis une formule et une option.`); return; }
      if (m.slots.length !== v.count) { setErr(`Personne ${i + 1} : choisis ${v.count} créneau${v.count > 1 ? "x" : ""}.`); return; }
    }
    setBusy(true);
    try {
      const r = await post<{ ref: string; total: number; lines: Line[] }>("/inscriptions", { data: { members: members.map(({ key: _k, ...m }) => m), payment, message, consent: { rules, policy, image }, website: trap } });
      setDone({ ...r, snapshot: members }); window.scrollTo({ top: 0 });
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }

  if (!cfg.open) return (<><PageHead eyebrow={cfg.season} title="Inscriptions au club" /><Page><p className="m-0 max-w-2xl text-lg">Les inscriptions ne sont pas ouvertes pour le moment. Pour toute question, écris au club{cfg.contactEmail ? <> : <b>{cfg.contactEmail}</b></> : ""}.</p></Page></>);

  if (done) return (
    <>
      <PageHead eyebrow={cfg.season} title="Merci, c'est bien reçu" />
      <Page>
        <div className="grid max-w-2xl gap-4">
          <p className="m-0 text-lg">Ton inscription est enregistrée. Le club te recontactera pour confirmer les créneaux et le règlement. Garde ce numéro : <b className="rounded bg-champagne-soft px-2 py-0.5 font-mono">{done.ref}</b></p>
          <ul className="m-0 grid gap-2 p-0" style={{ listStyle: "none" }}>
            {done.snapshot.map((m, i) => { const f = cfg.formulas.find((x) => x.id === m.formulaId); const v = f?.variants.find((x) => x.id === m.variantId); const l = done.lines[i]; return (
              <li key={m.key} className="rounded border border-line bg-white p-3"><b>{m.firstName} {m.lastName}</b> · {f?.name} · {v?.label}{m.slots.length ? <> ({m.slots.map((s) => f?.slots.find((x) => x.id === s)?.label).join(", ")})</> : null}
                {l.base > 0 && <div className="text-sm text-muted">{euro(l.base)}{l.percent ? ` − ${l.percent} % famille = ` : " = "}<b>{euro(l.final)}</b></div>}</li>); })}
          </ul>
          {done.total > 0 && <p className="m-0 text-xl">Total : <b>{euro(done.total)}</b></p>}
          <p className="m-0 text-sm text-muted">Une erreur ? Écris au club en donnant ton numéro{cfg.contactEmail ? <> à <b>{cfg.contactEmail}</b></> : ""}.</p>
        </div>
      </Page>
    </>
  );

  return (
    <>
      <PageHead eyebrow={cfg.season} title="Inscriptions au club" />
      <Page>
        <form onSubmit={send} className="grid max-w-3xl gap-6" noValidate>
          {cfg.intro && <p className="m-0 whitespace-pre-line text-lg">{cfg.intro}</p>}

          <section className="grid gap-4" aria-label="Les personnes à inscrire">
            <h2 className="m-0 text-xl">1 · Qui s'inscrit ?</h2>
            {members.map((m, i) => <MemberCard key={m.key} n={i + 1} m={m} cfg={cfg} line={lines[i]} onChange={(p) => set(m.key, p)} onCopy={i > 0 ? () => set(m.key, { parentName: members[0].parentName, email: members[0].email, phone: members[0].phone, address: members[0].address, postalCode: members[0].postalCode, city: members[0].city }) : undefined} onRemove={members.length > 1 ? () => setMembers((l) => l.filter((x) => x.key !== m.key)) : undefined} />)}
            {members.length < MAX_MEMBERS && <button type="button" className="btn-outline justify-self-start" onClick={() => setMembers((l) => [...l, blank(l[0]?.lastName)])}>＋ Ajouter une autre personne de la famille</button>}
            {cfg.discounts[1] > 0 && <p className="m-0 text-sm text-muted">Réduction famille : {cfg.discounts[1]} % pour la 2e personne, {cfg.discounts[2]} % à partir de la 3e (appliquée sur les formules les moins chères).</p>}
          </section>

          <section className="grid gap-3 rounded border-2 border-ink bg-white p-4" aria-label="Panier">
            <h2 className="m-0 text-xl">2 · Mon panier</h2>
            <ul className="m-0 grid gap-1.5 p-0" style={{ listStyle: "none" }}>
              {members.map((m, i) => { const f = cfg.formulas.find((x) => x.id === m.formulaId); const v = f?.variants.find((x) => x.id === m.variantId); const l = lines[i]; return (
                <li key={m.key} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-1.5 text-sm">
                  <span><b>{m.firstName || `Personne ${i + 1}`}</b> · {v ? `${f?.name} · ${v.label}` : <i className="text-muted">formule à choisir</i>}</span>
                  <span>{v && l.base > 0 ? <>{l.percent ? <s className="mr-1 text-muted">{euro(l.base)}</s> : null}<b>{euro(l.final)}</b>{l.percent ? <small className="ml-1 text-ok">−{l.percent} %</small> : null}</> : v ? <i className="text-muted">tarif à confirmer</i> : null}</span>
                </li>); })}
            </ul>
            <p className="m-0 text-xl">{noPrices ? "Le club te confirmera le tarif." : <>Total : <b>{euro(total)}</b></>}</p>
            {cfg.payments.length > 0 && <Field label="Comment penses-tu régler ?" id="pay"><select id="pay" className="input" value={payment} onChange={(e) => setPayment(e.target.value)}><option value="">— Choisir —</option>{cfg.payments.map((p) => <option key={p}>{p}</option>)}</select></Field>}
            <Field label="Un message pour le club (facultatif)" id="msg"><textarea id="msg" className="input min-h-20 py-2" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
            <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}><label>Ne pas remplir<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
            <div className="grid gap-2">
              {cfg.rules && <details className="rounded border border-line bg-paper p-2 text-sm"><summary className="cursor-pointer font-semibold">Lire le règlement du club</summary><p className="m-0 mt-2 whitespace-pre-line">{cfg.rules}</p></details>}
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-5" checked={rules} onChange={(e) => setRules(e.target.checked)} /><span>J'accepte le règlement du club. *</span></label>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-5" checked={policy} onChange={(e) => setPolicy(e.target.checked)} /><span>J'ai lu comment le club garde mes informations. *</span></label>
              <details className="rounded border border-line bg-paper p-2 text-sm"><summary className="cursor-pointer font-semibold">Comment le club garde mes informations</summary><p className="m-0 mt-2 whitespace-pre-line">{cfg.policy}</p></details>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-5" checked={image} onChange={(e) => setImage(e.target.checked)} /><span>J'autorise le club à publier des photos des inscrits (facultatif, modifiable à tout moment).</span></label>
            </div>
            <Err msg={err} />
            <button className="btn-clay justify-self-start" disabled={busy || !rules || !policy}>{busy ? "Envoi…" : "✔ Envoyer mon inscription"}</button>
          </section>
        </form>
      </Page>
    </>
  );
}

function MemberCard({ n, m, cfg, line, onChange, onRemove, onCopy }: { onCopy?: () => void; n: number; m: M; cfg: InscConfig; line: Line; onChange: (p: Partial<M>) => void; onRemove?: () => void }) {
  const age = m.birthDate ? ageAt(m.birthDate) : null;
  const formula = cfg.formulas.find((f) => f.id === m.formulaId); const variant = formula?.variants.find((v) => v.id === m.variantId);
  // On ne propose QUE ce à quoi la personne a droit d'après son âge et sa classe ; tant que les renseignements ne sont pas remplis, aucune formule
  const ready = age !== null && !!m.classe && age >= 0;
  const minor = age !== null && age >= 0 && age < 18;
  const cat = m.birthDate ? catOf(m.birthDate, cfg.refYear) : "";
  const offered = ready ? cfg.formulas.filter((f) => eligible(f, age, m.classe, cat)) : [];
  useEffect(() => { if (m.formulaId && !offered.some((f) => f.id === m.formulaId)) onChange({ formulaId: "", variantId: "", slots: [] }); }, [m.birthDate, m.classe]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v: { id: string; count: number }) => onChange({ variantId: v.id, slots: m.slots.slice(0, v.count) });
  const toggle = (id: string) => { if (!variant) return; if (m.slots.includes(id)) onChange({ slots: m.slots.filter((s) => s !== id) }); else if (m.slots.length < variant.count) onChange({ slots: [...m.slots, id] }); else if (variant.count === 1) onChange({ slots: [id] }); };
  return (
    <fieldset className="grid gap-3 rounded border border-line bg-white p-4">
      <legend className="flex items-center gap-3 px-1 font-serif text-lg">Personne {n}{onRemove && <button type="button" className="btn-outline btn-sm" onClick={onRemove}>Retirer</button>}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Prénom *" id={`p${m.key}-fn`}><input id={`p${m.key}-fn`} className="input" value={m.firstName} onChange={(e) => onChange({ firstName: e.target.value })} /></Field>
        <Field label="Nom *" id={`p${m.key}-ln`}><input id={`p${m.key}-ln`} className="input" value={m.lastName} onChange={(e) => onChange({ lastName: e.target.value })} /></Field>
        <Field label="Date de naissance *" id={`p${m.key}-bd`} hint={age !== null && age < 19 ? `Catégorie sportive : ${catLabel(cat)}` : undefined}><input id={`p${m.key}-bd`} type="date" className="input" value={m.birthDate} onChange={(e) => onChange({ birthDate: e.target.value })} /></Field>
        <Field label="Classe ou situation *" id={`p${m.key}-cl`}><select id={`p${m.key}-cl`} className="input" value={m.classe} onChange={(e) => onChange({ classe: e.target.value })}><option value="">— Choisir —</option>{["Enfant ou jeune scolarisé", "Autre situation"].map((g) => <optgroup key={g} label={g}>{CLASSES.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>)}</select></Field>
        <Field label="Fille ou garçon" id={`p${m.key}-sx`}><select id={`p${m.key}-sx`} className="input" value={m.sex} onChange={(e) => onChange({ sex: e.target.value })}><option value="">—</option><option value="F">Fille / femme</option><option value="M">Garçon / homme</option></select></Field>
      </div>
      {minor ? <p className="m-0 rounded border border-line bg-paper p-2 text-sm"><b>{m.firstName || "L'enfant"} est mineur :</b> les coordonnées ci-dessous sont celles du <b>parent</b> (ou du responsable), qui remplit le formulaire.</p> : <b className="text-sm">Coordonnées de {m.firstName || "cette personne"}</b>}
      <div className="grid gap-3 sm:grid-cols-2">
        {minor && <Field label="Nom et prénom du parent *" id={`p${m.key}-pn`}><input id={`p${m.key}-pn`} className="input" autoComplete="name" value={m.parentName} onChange={(e) => onChange({ parentName: e.target.value })} /></Field>}
        <Field label={minor ? "E-mail du parent *" : "E-mail *"} id={`p${m.key}-em`}><input id={`p${m.key}-em`} type="email" className="input" autoComplete="email" value={m.email} onChange={(e) => onChange({ email: e.target.value })} /></Field>
        <Field label={minor ? "Téléphone du parent *" : "Téléphone *"} id={`p${m.key}-ph`}><input id={`p${m.key}-ph`} type="tel" className="input" autoComplete="tel" value={m.phone} onChange={(e) => onChange({ phone: e.target.value })} /></Field>
        <Field label={minor ? "Adresse du parent (rue) *" : "Adresse (rue) *"} id={`p${m.key}-ad`}><input id={`p${m.key}-ad`} className="input" autoComplete="street-address" value={m.address} onChange={(e) => onChange({ address: e.target.value })} /></Field>
        <div className="grid grid-cols-[7rem_1fr] gap-3">
          <Field label="Code postal *" id={`p${m.key}-cp`}><input id={`p${m.key}-cp`} className="input" inputMode="numeric" autoComplete="postal-code" value={m.postalCode} onChange={(e) => onChange({ postalCode: e.target.value })} /></Field>
          <Field label="Ville *" id={`p${m.key}-ci`}><input id={`p${m.key}-ci`} className="input" autoComplete="address-level2" value={m.city} onChange={(e) => onChange({ city: e.target.value })} /></Field>
        </div>
      </div>
      {onCopy && <button type="button" className="btn-outline btn-sm justify-self-start" onClick={onCopy}>Reprendre le parent, l'e-mail, le téléphone et l'adresse de la personne 1</button>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={!m.isNew} onChange={(e) => onChange({ isNew: !e.target.checked })} /> Déjà adhérent au club la saison dernière</label>

      <div className="grid gap-2" role="radiogroup" aria-label={`Formule de la personne ${n}`}>
        <b className="text-sm">Quelle formule ? *</b>
        {!ready && <p className="m-0 rounded border border-dashed border-stone bg-paper p-3 text-sm text-muted">Écris d'abord la date de naissance et choisis la classe : le site te montrera les formules auxquelles {m.firstName || "cette personne"} a droit.</p>}
        {ready && !offered.length && <p role="status" className="m-0 rounded border border-[#c9ac00] bg-[#fff8d6] p-3 text-sm font-semibold text-[#5c4300]">Aucune formule n'est ouverte pour ce profil ({age} ans). Vérifie la date de naissance et la classe, ou écris au club{cfg.contactEmail ? ` : ${cfg.contactEmail}` : ""}.</p>}
        {offered.map((f) => { const on = m.formulaId === f.id; const p = fromPrice(f); return (
          <label key={f.id} className={"flex cursor-pointer items-start gap-3 rounded border-2 p-3 " + (on ? "border-ink bg-champagne-soft" : "border-line bg-paper")}>
            <input type="radio" name={`f${m.key}`} className="mt-1 size-5" checked={on} onChange={() => onChange({ formulaId: f.id, variantId: f.variants.length === 1 ? f.variants[0].id : "", slots: [] })} />
            <span className="grid gap-0.5"><b>{f.name}{p > 0 && <span className="ml-2 font-normal text-muted">à partir de {euro(p)}</span>}</b>{f.desc && <span className="text-sm text-muted">{f.desc}</span>}</span>
          </label>); })}
      </div>

      {formula && formula.variants.length > 1 && (
        <div className="grid gap-2" role="radiogroup" aria-label="Option"><b className="text-sm">Combien de cours ? *</b>
          {formula.variants.map((v) => <label key={v.id} className={"flex cursor-pointer items-center gap-3 rounded border-2 p-2.5 " + (m.variantId === v.id ? "border-ink bg-champagne-soft" : "border-line bg-paper")}><input type="radio" name={`v${m.key}`} className="size-5" checked={m.variantId === v.id} onChange={() => pick(v)} /><span>{v.label}{v.price > 0 && <b className="ml-2">{euro(v.price)}</b>}</span></label>)}
        </div>)}

      {formula && variant && variant.count > 0 && (
        <div className="grid gap-2"><b className="text-sm">{formula.slotsHelp || "Choisis les créneaux"} ({m.slots.length} sur {variant.count}) *</b>
          <div className="flex flex-wrap gap-2">{formula.slots.map((s) => { const on = m.slots.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => toggle(s.id)} disabled={!on && m.slots.length >= variant.count && variant.count > 1} className={"min-h-11 rounded-full border-2 px-4 text-sm font-semibold " + (on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink disabled:opacity-40")}>{on ? "✔ " : ""}{s.label}</button>; })}</div>
        </div>)}

      {formula && variant && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="N° de licence (si tu l'as)" id={`p${m.key}-li`}><input id={`p${m.key}-li`} className="input" value={m.licence} onChange={(e) => onChange({ licence: e.target.value })} /></Field>
          {(formula.id === "compet" || formula.id === "adulte" || formula.id === "ecole2") && <Field label="Classement ou niveau (si tu en as un)" id={`p${m.key}-rk`}><input id={`p${m.key}-rk`} className="input" placeholder="ex. 30/2, débutant…" value={m.ranking} onChange={(e) => onChange({ ranking: e.target.value })} /></Field>}
          {cfg.questions.map((q) => <Field key={q.id} label={q.label + (q.required ? " *" : "")} id={`p${m.key}-q${q.id}`}><input id={`p${m.key}-q${q.id}`} className="input" value={m.answers[q.id] ?? ""} onChange={(e) => onChange({ answers: { ...m.answers, [q.id]: e.target.value } })} /></Field>)}
          <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1 size-5" checked={m.health} onChange={(e) => onChange({ health: e.target.checked })} /><span>Je fournirai un certificat médical ou le questionnaire de santé demandé par le club.</span></label>
        </div>)}
      {variant && line && line.base > 0 && <p className="m-0 text-right text-sm">{line.percent ? <>Tarif {euro(line.base)} − {line.percent} % famille = </> : "Tarif : "}<b>{euro(line.final)}</b></p>}
    </fieldset>
  );
}
