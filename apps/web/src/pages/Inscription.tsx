import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { get, post } from "../api";
import { ClubLogo, Err, Field, Skeleton } from "../components/ui";
import { ageAt, catLabel, catOf, CLASSES, eligible, euro, Formula, InscConfig, Line, MAX_MEMBERS, priceLines, SCHOOL_IDS, totalOf } from "../inscription";

// Formulaire d'inscription des adhérents (public, sans compte) : un assistant en étapes.
// Famille (responsable) → Personnes et formules → Panier → Récapitulatif → Confirmation.
// Le site ne propose JAMAIS une formule à laquelle la personne n'a pas droit (âge, niveau scolaire, étudiant) ; le serveur recalcule tous les prix.
type M = { key: number; firstName: string; lastName: string; birthDate: string; classe: string; sex: string; isNew: boolean; licence: string; ranking: string; health: boolean; formulaId: string; variantId: string; slots: string[]; answers: Record<string, string> };
type Contact = { firstName: string; lastName: string; email: string; phone: string; address: string; postalCode: string; city: string };
let seq = 1;
const blank = (lastName = ""): M => ({ key: seq++, firstName: "", lastName, birthDate: "", classe: "", sex: "", isNew: true, licence: "", ranking: "", health: false, formulaId: "", variantId: "", slots: [], answers: {} });
const NAVY = "#14284b", ORANGE = "#d9560b";
const STEPS = ["Famille", "Personnes", "Panier", "Récapitulatif", "Confirmation"];
const DRAFT = "cc-inscription-brouillon";
const fromPrice = (f: Formula) => { const p = f.variants.map((v) => v.price).filter((x) => x > 0); return p.length ? Math.min(...p) : 0; };
const EMPTY: Contact = { firstName: "", lastName: "", email: "", phone: "", address: "", postalCode: "", city: "" };
const slotLabels = (f: Formula | undefined, m: M) => m.slots.map((s) => f?.slots.find((x) => x.id === s)?.label ?? s).join(" + ");

export default function Inscription() {
  const [cfg, setCfg] = useState<InscConfig | null>(null);
  const [err, setErr] = useState("");
  const [step, setStep] = useState(0);
  const [contact, setContact] = useState<Contact>(EMPTY);
  const [members, setMembers] = useState<M[]>([blank()]);
  const [payment, setPayment] = useState(""); const [message, setMessage] = useState("");
  const [certify, setCertify] = useState(false); const [policy, setPolicy] = useState(false); const [image, setImage] = useState(false); const [trap, setTrap] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ref: string; total: number; lines: Line[]; snapshot: M[]; contact: Contact } | null>(null);
  const [open, setOpen] = useState(0); // personne dont la fiche est ouverte (étape 2)

  useEffect(() => { get<InscConfig>("/inscriptions/config").then(setCfg).catch((e) => setErr((e as Error).message)); }, []);
  // Le brouillon est gardé dans CE navigateur seulement (rien n'est envoyé) : on peut fermer la page et reprendre
  useEffect(() => {
    try { const d = JSON.parse(localStorage.getItem(DRAFT) || "null"); if (d?.contact && Array.isArray(d.members) && d.members.length) { setContact({ ...EMPTY, ...d.contact }); setMembers(d.members.map((m: M) => ({ ...blank(), ...m, key: seq++ }))); setPayment(d.payment || ""); setMessage(d.message || ""); setStep(Math.min(Number(d.step) || 0, 3)); } } catch { /* brouillon illisible : on repart de zéro */ }
  }, []);
  useEffect(() => { if (done) return; try { localStorage.setItem(DRAFT, JSON.stringify({ contact, members, payment, message, step })); } catch { /* stockage indisponible */ } }, [contact, members, payment, message, step, done]);

  const lines = useMemo(() => (cfg ? priceLines(cfg, members.map((m) => ({ formulaId: m.formulaId, variantId: m.variantId }))) : []), [cfg, members]);
  if (!cfg) return err ? <Shell step={0}><Err msg={err} /></Shell> : <Shell step={0}><Skeleton /></Shell>;
  const set = (key: number, patch: Partial<M>) => setMembers((l) => l.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  const initial = Math.round(members.reduce((t, m, i) => t + (m.variantId ? lines[i].base : 0), 0) * 100) / 100;
  const total = totalOf(lines.filter((_, i) => members[i].variantId));
  const saved = Math.round((initial - total) * 100) / 100;
  const noPrices = cfg.formulas.every((f) => f.variants.every((v) => v.price === 0));
  const go = (n: number) => { setErr(""); setStep(n); window.scrollTo({ top: 0 }); };

  function checkContact(): string {
    if (!contact.lastName.trim() || !contact.firstName.trim()) return "Écris le nom et le prénom du responsable.";
    if (!contact.address.trim() || !contact.postalCode.trim() || !contact.city.trim()) return "Écris l'adresse complète (rue, code postal et ville).";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact.email.trim())) return "L'adresse e-mail n'a pas l'air correcte.";
    if (!/^[0-9 +().-]{6,20}$/.test(contact.phone.trim())) return "Le numéro de téléphone n'a pas l'air correct.";
    return "";
  }
  function checkMember(m: M, i: number): string {
    const f = cfg!.formulas.find((x) => x.id === m.formulaId); const v = f?.variants.find((x) => x.id === m.variantId);
    if (!m.firstName.trim() || !m.lastName.trim() || !m.birthDate) return `Personne ${i + 1} : écris le prénom, le nom et la date de naissance.`;
    if (!m.classe) return `Personne ${i + 1} : ${ageAt(m.birthDate) < 18 ? "choisis le niveau scolaire" : "indique le statut (adulte ou étudiant)"}.`;
    if (!f || !v) return `Personne ${i + 1} : choisis une formule.`;
    if (m.slots.length !== v.count) return `Personne ${i + 1} : choisis ${v.count} créneau${v.count > 1 ? "x" : ""}.`;
    for (const q of cfg!.questions) if (q.required && !(m.answers[q.id] ?? "").trim()) return `Personne ${i + 1} : réponds à « ${q.label} ».`;
    return "";
  }
  function next() {
    setErr("");
    if (step === 0) { const e = checkContact(); if (e) { setErr(e); return; } setMembers((l) => l.map((m) => (m.lastName ? m : { ...m, lastName: contact.lastName }))); go(1); return; }
    if (step === 1) { for (const [i, m] of members.entries()) { const e = checkMember(m, i); if (e) { setErr(e); setOpen(i); return; } } go(2); return; }
    if (step === 2) go(3);
  }
  function addPerson() { if (members.length >= MAX_MEMBERS) return; setMembers((l) => [...l, blank(contact.lastName)]); setOpen(members.length); go(1); }
  function edit(i: number) { setOpen(i); go(1); }
  function removeAt(i: number) {
    if (members.length < 2) return;
    if (!window.confirm(`Retirer ${members[i].firstName || `la personne ${i + 1}`} de l'inscription ?`)) return;
    setMembers((l) => l.filter((_, k) => k !== i)); setOpen(0);
  }

  async function send(e: FormEvent) {
    e.preventDefault(); setErr("");
    const c = checkContact(); if (c) { setErr(c); return; }
    for (const [i, m] of members.entries()) { const x = checkMember(m, i); if (x) { setErr(x); return; } }
    setBusy(true);
    try {
      const r = await post<{ ref: string; total: number; lines: Line[] }>("/inscriptions", { data: { contact, members: members.map(({ key: _k, ...m }) => m), payment, message, consent: { rules: certify, policy, image }, website: trap } });
      setDone({ ...r, snapshot: members, contact }); try { localStorage.removeItem(DRAFT); } catch { /* ignore */ } go(4);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }

  if (!cfg.open) return (<Shell step={0} season={cfg.season} noBar><p className="m-0 max-w-2xl text-lg">Les inscriptions ne sont pas ouvertes pour le moment. Pour toute question, écris au club{cfg.contactEmail ? <> : <b>{cfg.contactEmail}</b></> : ""}.</p></Shell>);

  if (done) return <Shell step={4} season={cfg.season}><Confirmation cfg={cfg} done={done} /></Shell>;

  return (
    <Shell step={step} season={cfg.season}>
      <form onSubmit={send} className="grid gap-6" noValidate>
        {step === 0 && (
          <section className="grid gap-4" aria-label="La famille">
            <StepTitle n={1} title="La famille" sub="Les coordonnées de la personne responsable de l'inscription (le parent pour un enfant). Elle gère le panier de toute la famille." />
            {cfg.intro && <p className="m-0 whitespace-pre-line rounded-lg bg-white p-4 text-[0.95rem] shadow-sm">{cfg.intro}</p>}
            <div className="grid gap-3 rounded-lg bg-white p-4 shadow-sm sm:grid-cols-2">
              <Field label="Nom *" id="c-ln"><input id="c-ln" className="input" autoComplete="family-name" value={contact.lastName} onChange={(e) => setContact({ ...contact, lastName: e.target.value })} /></Field>
              <Field label="Prénom *" id="c-fn"><input id="c-fn" className="input" autoComplete="given-name" value={contact.firstName} onChange={(e) => setContact({ ...contact, firstName: e.target.value })} /></Field>
              <div className="sm:col-span-2"><Field label="Adresse (numéro et rue) *" id="c-ad"><input id="c-ad" className="input" autoComplete="street-address" value={contact.address} onChange={(e) => setContact({ ...contact, address: e.target.value })} /></Field></div>
              <Field label="Code postal *" id="c-cp"><input id="c-cp" className="input" inputMode="numeric" autoComplete="postal-code" value={contact.postalCode} onChange={(e) => setContact({ ...contact, postalCode: e.target.value })} /></Field>
              <Field label="Ville *" id="c-ci"><input id="c-ci" className="input" autoComplete="address-level2" value={contact.city} onChange={(e) => setContact({ ...contact, city: e.target.value })} /></Field>
              <Field label="Adresse e-mail *" id="c-em"><input id="c-em" type="email" className="input" autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} /></Field>
              <Field label="Numéro de téléphone *" id="c-ph"><input id="c-ph" type="tel" className="input" autoComplete="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} /></Field>
            </div>
          </section>
        )}

        {step === 1 && (
          <section className="grid gap-4" aria-label="Les personnes à inscrire">
            <StepTitle n={2} title="Les personnes à inscrire" sub="Une fiche par personne. Les formules proposées dépendent de l'âge et du niveau scolaire : tu ne vois que celles auxquelles la personne a droit." />
            {members.map((m, i) => <MemberCard key={m.key} n={i + 1} m={m} cfg={cfg} line={lines[i]} isOpen={open === i} onOpen={() => setOpen(i)} onChange={(p) => set(m.key, p)} onRemove={members.length > 1 ? () => removeAt(i) : undefined} />)}
            {members.length < MAX_MEMBERS && <button type="button" className="min-h-12 rounded-lg border-2 border-dashed px-4 text-base font-bold" style={{ borderColor: ORANGE, color: ORANGE }} onClick={addPerson}>＋ Ajouter une personne</button>}
          </section>
        )}

        {step === 2 && (
          <section className="grid gap-4" aria-label="Le panier familial">
            <StepTitle n={3} title="Le panier de la famille" sub="Tu peux modifier une personne, changer sa formule, en retirer ou en ajouter. Le total se recalcule tout seul." />
            <Cart cfg={cfg} members={members} lines={lines} onEdit={edit} onRemove={removeAt} />
            <Totals cfg={cfg} count={members.filter((m) => m.variantId).length} initial={initial} saved={saved} total={total} noPrices={noPrices} />
            {members.length < MAX_MEMBERS && <button type="button" className="min-h-11 justify-self-start rounded-lg border-2 px-4 text-sm font-bold" style={{ borderColor: ORANGE, color: ORANGE }} onClick={addPerson}>＋ Ajouter une personne</button>}
          </section>
        )}

        {step === 3 && (
          <section className="grid gap-4" aria-label="Récapitulatif">
            <StepTitle n={4} title="Récapitulatif avant validation" sub="Relis tout : rien n'est enregistré tant que tu n'as pas validé." />
            <div className="grid gap-1 rounded-lg bg-white p-4 text-sm shadow-sm"><b className="text-base">Responsable de l'inscription</b>
              <span>{contact.firstName} {contact.lastName.toUpperCase()}</span><span>{contact.address}, {contact.postalCode} {contact.city}</span><span>{contact.email} · {contact.phone}</span>
              <button type="button" className="mt-1 justify-self-start text-sm font-semibold underline" onClick={() => go(0)}>Modifier</button></div>
            <Cart cfg={cfg} members={members} lines={lines} onEdit={edit} onRemove={removeAt} detail />
            <Totals cfg={cfg} count={members.filter((m) => m.variantId).length} initial={initial} saved={saved} total={total} noPrices={noPrices} />
            {cfg.payments.length > 0 && <div className="rounded-lg bg-white p-4 shadow-sm"><Field label="Comment penses-tu régler ? (aucun paiement en ligne : le club te dira comment faire)" id="pay"><select id="pay" className="input" value={payment} onChange={(e) => setPayment(e.target.value)}><option value="">— Choisir —</option>{cfg.payments.map((p) => <option key={p}>{p}</option>)}</select></Field></div>}
            <div className="rounded-lg bg-white p-4 shadow-sm"><Field label="Un message pour le club (facultatif)" id="msg"><textarea id="msg" className="input min-h-20 py-2" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /></Field></div>
            <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}><label>Ne pas remplir<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
            <div className="grid gap-3 rounded-lg bg-white p-4 shadow-sm">
              {cfg.rules && <details className="rounded border border-line bg-paper p-2 text-sm"><summary className="cursor-pointer font-semibold">Lire le règlement du club</summary><p className="m-0 mt-2 whitespace-pre-line">{cfg.rules}</p></details>}
              <label className="flex items-start gap-3 text-[0.95rem] font-semibold"><input type="checkbox" className="mt-0.5 size-6 shrink-0" checked={certify} onChange={(e) => setCertify(e.target.checked)} /><span>Je certifie que les informations renseignées sont exactes et je confirme les inscriptions des personnes indiquées dans ce formulaire. *</span></label>
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-6 shrink-0" checked={policy} onChange={(e) => setPolicy(e.target.checked)} /><span>J'ai lu comment le club garde ces informations (ci-dessous). *</span></label>
              <details className="rounded border border-line bg-paper p-2 text-sm"><summary className="cursor-pointer font-semibold">Comment le club garde ces informations</summary><p className="m-0 mt-2 whitespace-pre-line">{cfg.policy}</p></details>
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-6 shrink-0" checked={image} onChange={(e) => setImage(e.target.checked)} /><span>J'autorise le club à publier des photos des inscrits (facultatif, modifiable à tout moment).</span></label>
            </div>
            <Err msg={err} />
            <button className="min-h-14 rounded-lg px-6 text-base font-extrabold uppercase tracking-wide text-white shadow disabled:opacity-50" style={{ background: ORANGE }} disabled={busy || !certify || !policy}>{busy ? "Envoi…" : "Valider mon inscription"}</button>
          </section>
        )}

        {step < 3 && (
          <div className="grid gap-3">
            <Err msg={err} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              {step > 0 ? <button type="button" className="min-h-12 rounded-lg border-2 bg-white px-5 text-sm font-bold" style={{ borderColor: NAVY, color: NAVY }} onClick={() => go(step - 1)}>← Retour</button> : <span />}
              <button type="button" className="min-h-12 rounded-lg px-6 text-base font-bold text-white shadow" style={{ background: NAVY }} onClick={next}>{step === 2 ? "Voir le récapitulatif →" : "Continuer →"}</button>
            </div>
          </div>
        )}
        {step === 3 && <button type="button" className="min-h-11 justify-self-start text-sm font-semibold underline" onClick={() => go(2)}>← Retour au panier</button>}
      </form>
    </Shell>
  );
}

// ───── Cadre de la page : bandeau bleu foncé, orange, barre de progression
function Shell({ step, season, noBar, children }: { step: number; season?: string; noBar?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-screen" style={{ background: "#f3f5fa", color: "#1c2433" }}>
      <header style={{ background: NAVY }} className="text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-5">
          <ClubLogo label="Tennis Club de Houdan" className="size-14 text-white" />
          <div className="min-w-0"><p className="m-0 text-sm font-extrabold uppercase tracking-[0.18em]" style={{ color: "#ff9a52" }}>Tennis Club de Houdan</p><h1 className="m-0 text-2xl font-extrabold leading-tight text-white sm:text-3xl" style={{ fontFamily: "inherit" }}>Formulaire d'inscription</h1>{season && <p className="m-0 text-sm text-white/80">{season}</p>}</div>
        </div>
        <div className="h-1.5" style={{ background: ORANGE }} />
      </header>
      <main className="mx-auto grid max-w-3xl gap-5 px-4 py-6">
        {!noBar && <Progress step={step} />}
        {children}
      </main>
    </div>
  );
}
function Progress({ step }: { step: number }) {
  return (
    <nav aria-label="Étapes de l'inscription">
      <p className="m-0 mb-2 text-sm font-bold" style={{ color: NAVY }}>Étape {step + 1} sur {STEPS.length} · {STEPS[step]}</p>
      <ol className="m-0 grid list-none grid-cols-5 gap-1.5 p-0">
        {STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className="grid gap-1 text-center"><span className="h-2 rounded-full" style={{ background: i <= step ? ORANGE : "#d3d9e6" }} /><span className={"hidden text-[0.7rem] sm:block " + (i === step ? "font-extrabold" : "")} style={{ color: i <= step ? NAVY : "#7a8499" }}>{s}</span></li>)}
      </ol>
    </nav>
  );
}
function StepTitle({ n, title, sub }: { n: number; title: string; sub: string }) {
  return <div className="grid gap-1"><h2 className="m-0 flex items-center gap-3 text-xl font-extrabold" style={{ color: NAVY, fontFamily: "inherit" }}><span className="grid size-9 shrink-0 place-items-center rounded-full text-base text-white" style={{ background: ORANGE }}>{n}</span>{title}</h2><p className="m-0 text-sm text-[#4a5468]">{sub}</p></div>;
}

// ───── Fiche d'une personne : identité, niveau scolaire / statut étudiant, puis formules accessibles
function MemberCard({ n, m, cfg, line, isOpen, onOpen, onChange, onRemove }: { n: number; m: M; cfg: InscConfig; line: Line | undefined; isOpen: boolean; onOpen: () => void; onChange: (p: Partial<M>) => void; onRemove?: () => void }) {
  const age = m.birthDate && m.birthDate.length === 10 ? ageAt(m.birthDate) : null;
  const child = age !== null && age < 18;
  const formula = cfg.formulas.find((f) => f.id === m.formulaId); const variant = formula?.variants.find((v) => v.id === m.variantId);
  const ready = age !== null && age >= 0 && !!m.classe;
  const cat = age !== null ? catOf(m.birthDate, cfg.refYear) : "";
  const offered = ready ? cfg.formulas.filter((f) => eligible(f, age, m.classe, cat)) : [];
  const groups = [...new Set(offered.map((f) => f.group || "Autres formules"))];
  // si l'âge change (enfant ↔ adulte), le niveau scolaire ou le statut ne convient plus : on le redemande
  useEffect(() => {
    if (age === null) return;
    const okClasse = child ? SCHOOL_IDS.includes(m.classe) : ["adulte", "etu", "term"].includes(m.classe);
    if (m.classe && !okClasse) onChange({ classe: "", formulaId: "", variantId: "", slots: [] });
  }, [age === null ? -1 : child]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (m.formulaId && !offered.some((f) => f.id === m.formulaId)) onChange({ formulaId: "", variantId: "", slots: [] }); }, [m.birthDate, m.classe]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v: { id: string; count: number }) => onChange({ variantId: v.id, slots: m.slots.slice(0, v.count) });
  const toggle = (id: string) => { if (!variant) return; if (m.slots.includes(id)) onChange({ slots: m.slots.filter((s) => s !== id) }); else if (m.slots.length < variant.count) onChange({ slots: [...m.slots, id] }); else if (variant.count === 1) onChange({ slots: [id] }); };
  const title = [m.firstName, m.lastName].filter(Boolean).join(" ") || `Personne ${n}`;
  if (!isOpen) return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3 shadow-sm"><span className="text-sm"><b>{title}</b> · {formula ? `${formula.name} · ${variant?.label ?? ""}` : <i className="text-[#4a5468]">formule à choisir</i>}{line && line.base > 0 && variant ? <> · <b>{euro(line.base)}</b></> : null}</span>
      <span className="flex gap-2"><button type="button" className="min-h-10 rounded-lg border-2 px-3 text-sm font-bold" style={{ borderColor: NAVY, color: NAVY }} onClick={onOpen}>Modifier</button>{onRemove && <button type="button" className="min-h-10 rounded-lg border-2 border-line px-3 text-sm" onClick={onRemove}>Retirer</button>}</span></div>);
  return (
    <fieldset className="grid gap-4 rounded-lg border-2 bg-white p-4 shadow-sm" style={{ borderColor: NAVY }}>
      <legend className="flex items-center gap-3 rounded px-2 py-0.5 text-base font-extrabold text-white" style={{ background: NAVY }}>Personne {n}{m.firstName ? ` · ${m.firstName}` : ""}{onRemove && <button type="button" className="rounded bg-white/20 px-2 py-0.5 text-xs font-bold" onClick={onRemove}>Retirer</button>}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom *" id={`p${m.key}-ln`}><input id={`p${m.key}-ln`} className="input" value={m.lastName} onChange={(e) => onChange({ lastName: e.target.value })} /></Field>
        <Field label="Prénom *" id={`p${m.key}-fn`}><input id={`p${m.key}-fn`} className="input" value={m.firstName} onChange={(e) => onChange({ firstName: e.target.value })} /></Field>
        <Field label="Date de naissance *" id={`p${m.key}-bd`} hint={age !== null && age >= 0 && age < 19 ? `${age} ans · catégorie sportive : ${catLabel(cat)}` : age !== null && age >= 19 ? `${age} ans` : undefined}><input id={`p${m.key}-bd`} type="date" className="input" value={m.birthDate} onChange={(e) => onChange({ birthDate: e.target.value })} /></Field>
        {age !== null && age >= 0 && child && <Field label="Niveau scolaire *" id={`p${m.key}-cl`}><select id={`p${m.key}-cl`} className="input" value={m.classe} onChange={(e) => onChange({ classe: e.target.value })}><option value="">— Choisir —</option>{CLASSES.filter((c) => SCHOOL_IDS.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>}
        {age !== null && age >= 18 && (
          <div className="grid gap-1.5" role="radiogroup" aria-label="Statut"><b className="text-sm">Statut *</b>
            {[["adulte", "Adulte"], ["etu", "Étudiant(e)"], ["term", "Lycéen(ne) (Terminale)"]].map(([id, label]) => <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border-2 px-3" style={{ borderColor: m.classe === id ? ORANGE : "#d3d9e6", background: m.classe === id ? "#fff1e6" : "#fff", fontWeight: m.classe === id ? 700 : 400 }}><input type="radio" name={`st${m.key}`} className="size-5" checked={m.classe === id} onChange={() => onChange({ classe: id })} />{label}</label>)}
          </div>)}
      </div>

      <div className="grid gap-3" role="radiogroup" aria-label={`Formule de la personne ${n}`}>
        <b className="text-base" style={{ color: NAVY }}>Quelle formule ? *</b>
        {!ready && <p className="m-0 rounded-lg border border-dashed border-[#9aa4b8] bg-[#f3f5fa] p-3 text-sm text-[#4a5468]">Écris d'abord la date de naissance et {child || age === null ? "choisis le niveau scolaire" : "indique le statut"} : le site te montrera seulement les formules auxquelles {m.firstName || "cette personne"} a droit.</p>}
        {ready && !offered.length && <p role="status" className="m-0 rounded-lg border border-[#c9ac00] bg-[#fff8d6] p-3 text-sm font-semibold text-[#5c4300]">Aucune formule n'est ouverte pour ce profil ({age} ans). Vérifie la date de naissance et le niveau, ou écris au club{cfg.contactEmail ? ` : ${cfg.contactEmail}` : ""}.</p>}
        {groups.map((g) => (
          <div key={g} className="grid gap-2"><p className="m-0 border-b-2 pb-1 text-sm font-extrabold uppercase tracking-wide" style={{ color: g.startsWith("Centre de comp") ? ORANGE : NAVY, borderColor: g.startsWith("Centre de comp") ? ORANGE : "#d3d9e6" }}>{g}</p>
            {g.startsWith("Centre de comp") && <p className="m-0 text-xs text-[#4a5468]">Le centre de compétition est une filière à part, distincte de l'école de tennis loisir.</p>}
            {offered.filter((f) => (f.group || "Autres formules") === g).map((f) => { const on = m.formulaId === f.id; const p = fromPrice(f); return (
              <label key={f.id} className="flex cursor-pointer items-start gap-3 rounded-lg border-2 p-3" style={{ borderColor: on ? ORANGE : "#d3d9e6", background: on ? "#fff1e6" : "#fff" }}>
                <input type="radio" name={`f${m.key}`} className="mt-1 size-5 shrink-0" checked={on} onChange={() => onChange({ formulaId: f.id, variantId: f.variants.length === 1 ? f.variants[0].id : "", slots: [] })} />
                <span className="grid gap-0.5"><b>{f.name}{p > 0 && <span className="ml-2 font-normal text-[#4a5468]">{f.variants.length > 1 ? "dès " : ""}{euro(p)}</span>}</b>{f.desc && <span className="text-sm text-[#4a5468]">{f.desc}</span>}</span>
              </label>); })}
          </div>))}
      </div>

      {formula && formula.variants.length > 1 && (
        <div className="grid gap-2" role="radiogroup" aria-label="Option"><b className="text-sm">Combien d'heures par semaine ? *</b>
          {formula.variants.map((v) => <label key={v.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border-2 p-2.5" style={{ borderColor: m.variantId === v.id ? ORANGE : "#d3d9e6", background: m.variantId === v.id ? "#fff1e6" : "#fff" }}><input type="radio" name={`v${m.key}`} className="size-5" checked={m.variantId === v.id} onChange={() => pick(v)} /><span>{v.label}{v.price > 0 && <b className="ml-2">{euro(v.price)}</b>}</span></label>)}
        </div>)}

      {formula && variant && variant.count > 0 && (
        <div className="grid gap-2"><b className="text-sm">{formula.slotsHelp || "Choisis les créneaux"} ({m.slots.length} sur {variant.count}) *</b>
          <div className="flex flex-wrap gap-2">{formula.slots.map((s) => { const on = m.slots.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => toggle(s.id)} disabled={!on && m.slots.length >= variant.count && variant.count > 1} className="min-h-11 rounded-full border-2 px-4 text-sm font-semibold disabled:opacity-40" style={{ borderColor: on ? NAVY : "#d3d9e6", background: on ? NAVY : "#fff", color: on ? "#fff" : "#1c2433" }}>{on ? "✔ " : ""}{s.label}</button>; })}</div>
        </div>)}

      {formula && variant && (
        <details className="rounded-lg border border-[#d3d9e6] bg-[#f8f9fc] p-3">
          <summary className="cursor-pointer text-sm font-semibold">Informations en plus (licence, classement, santé…)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Fille ou garçon" id={`p${m.key}-sx`}><select id={`p${m.key}-sx`} className="input" value={m.sex} onChange={(e) => onChange({ sex: e.target.value })}><option value="">—</option><option value="F">Fille / femme</option><option value="M">Garçon / homme</option></select></Field>
            <Field label="N° de licence (si tu l'as)" id={`p${m.key}-li`}><input id={`p${m.key}-li`} className="input" value={m.licence} onChange={(e) => onChange({ licence: e.target.value })} /></Field>
            <Field label="Classement ou niveau (si tu en as un)" id={`p${m.key}-rk`}><input id={`p${m.key}-rk`} className="input" placeholder="ex. 30/2, débutant…" value={m.ranking} onChange={(e) => onChange({ ranking: e.target.value })} /></Field>
            <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" className="size-5" checked={!m.isNew} onChange={(e) => onChange({ isNew: !e.target.checked })} /> Déjà adhérent la saison dernière</label>
            <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1 size-5" checked={m.health} onChange={(e) => onChange({ health: e.target.checked })} /><span>Je fournirai un certificat médical ou le questionnaire de santé demandé par le club.</span></label>
          </div>
        </details>)}
      {formula && variant && cfg.questions.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">{cfg.questions.map((q) => <Field key={q.id} label={q.label + (q.required ? " *" : "")} id={`p${m.key}-q${q.id}`}><input id={`p${m.key}-q${q.id}`} className="input" value={m.answers[q.id] ?? ""} onChange={(e) => onChange({ answers: { ...m.answers, [q.id]: e.target.value } })} /></Field>)}</div>)}
      {variant && line && line.base > 0 && <p className="m-0 text-right text-sm">Tarif : <b>{euro(line.base)}</b></p>}
    </fieldset>
  );
}

// ───── Panier : une ligne par personne
function Cart({ cfg, members, lines, onEdit, onRemove, detail }: { cfg: InscConfig; members: M[]; lines: Line[]; onEdit: (i: number) => void; onRemove: (i: number) => void; detail?: boolean }) {
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {members.map((m, i) => { const f = cfg.formulas.find((x) => x.id === m.formulaId); const v = f?.variants.find((x) => x.id === m.variantId); const l = lines[i]; const age = m.birthDate ? ageAt(m.birthDate) : null; return (
        <li key={m.key} className="grid gap-2 rounded-lg bg-white p-4 shadow-sm" style={{ borderLeft: `6px solid ${ORANGE}` }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-base">{m.firstName} {m.lastName.toUpperCase()}</b>{age !== null && <span className="text-sm text-[#4a5468]">{age} ans</span>}</div>
          <p className="m-0 text-sm">{f ? <><b>{f.name}</b> · {v?.label}{m.slots.length > 0 && <> · {slotLabels(f, m)}</>}</> : <i className="text-[#a33]">Aucune formule choisie</i>}</p>
          {v && (l.base > 0 ? (
            <p className="m-0 text-sm">Tarif initial <b>{euro(l.base)}</b>{l.percent > 0 && <> · réduction famille <b style={{ color: "#1f7a45" }}>−{l.percent} % (−{euro(l.base - l.final)})</b></>} · <b className="text-base" style={{ color: NAVY }}>Prix final {euro(l.final)}</b></p>
          ) : <p className="m-0 text-sm text-[#4a5468]">Tarif à confirmer par le club</p>)}
          {detail && m.licence && <p className="m-0 text-xs text-[#4a5468]">Licence : {m.licence}</p>}
          <div className="flex flex-wrap gap-2"><button type="button" className="min-h-10 rounded-lg border-2 px-3 text-sm font-bold" style={{ borderColor: NAVY, color: NAVY }} onClick={() => onEdit(i)}>Modifier / changer de formule</button>{members.length > 1 && <button type="button" className="min-h-10 rounded-lg border-2 border-[#d3d9e6] px-3 text-sm" onClick={() => onRemove(i)}>Supprimer</button>}</div>
        </li>); })}
    </ul>
  );
}
function Totals({ cfg, count, initial, saved, total, noPrices }: { cfg: InscConfig; count: number; initial: number; saved: number; total: number; noPrices: boolean }) {
  if (noPrices) return <p className="m-0 rounded-lg bg-white p-4 shadow-sm">Le club te confirmera le tarif.</p>;
  return (
    <div className="grid gap-1.5 rounded-lg p-4 text-white shadow" style={{ background: NAVY }} aria-live="polite">
      <p className="m-0 flex justify-between text-sm"><span>Total initial</span><b>{euro(initial)}</b></p>
      <p className="m-0 flex justify-between text-sm"><span>Réductions famille</span><b style={{ color: "#8fe0ae" }}>−{euro(saved)}</b></p>
      <p className="m-0 flex justify-between border-t border-white/30 pt-2 text-xl"><span>Montant final à régler</span><b>{euro(total)}</b></p>
      {count > 1 && cfg.discounts[1] > 0 && <p className="m-0 text-xs text-white/75">{cfg.discounts[1]} % sur la 2e{cfg.discounts[2] === cfg.discounts[1] ? " et la 3e" : ""} personne{cfg.discounts[3] ? `, ${cfg.discounts[3]} % à partir de la 4e` : ""}, appliqués sur les formules les moins chères. Une seule réduction par personne.</p>}
    </div>
  );
}

// ───── Confirmation : on ne parle PAS de paiement (il n'y en a aucun en ligne) ; aucun e-mail n'est envoyé par le site
function Confirmation({ cfg, done }: { cfg: InscConfig; done: { ref: string; total: number; lines: Line[]; snapshot: M[]; contact: Contact } }) {
  const initial = Math.round(done.lines.reduce((t, l) => t + l.base, 0) * 100) / 100;
  const text = [`Inscription au Tennis Club de Houdan · dossier n° ${done.ref}`, `Responsable : ${done.contact.firstName} ${done.contact.lastName}`, "", ...done.snapshot.map((m, i) => { const f = cfg.formulas.find((x) => x.id === m.formulaId); const v = f?.variants.find((x) => x.id === m.variantId); const l = done.lines[i]; return `- ${m.firstName} ${m.lastName} (n° ${done.ref}-${i + 1}) : ${f?.name} · ${v?.label}${l.base > 0 ? ` · ${euro(l.base)}${l.percent ? ` − ${l.percent} %` : ""} = ${euro(l.final)}` : ""}`; }), "", done.total > 0 ? `Total : ${euro(done.total)} (à régler au club : aucun paiement en ligne)` : "Tarif à confirmer par le club."].join("\n");
  const mailto = `mailto:${encodeURIComponent(done.contact.email)}?subject=${encodeURIComponent(`Mon inscription au Tennis Club de Houdan · dossier ${done.ref}`)}&body=${encodeURIComponent(text)}`;
  return (
    <div className="grid gap-5">
      <section className="grid gap-3 rounded-xl p-6 text-center text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${NAVY}, #20407a)` }}>
        <p className="m-0 text-5xl" aria-hidden="true">🎾</p>
        <h2 className="m-0 text-2xl font-extrabold uppercase leading-tight text-white" style={{ fontFamily: "inherit" }}>Merci pour votre inscription au Tennis Club de Houdan !</h2>
        <p className="m-0 text-base">Votre demande d'inscription a bien été enregistrée.</p>
        <p className="m-0 text-base">Les inscriptions des membres de votre famille ont bien été prises en compte. Le club vous recontactera pour confirmer les créneaux et le règlement.</p>
        <p className="m-0 mx-auto rounded-lg px-5 py-3 text-lg" style={{ background: ORANGE }}>Numéro de dossier : <b className="font-mono text-xl tracking-wider">{done.ref}</b></p>
        <p className="m-0 text-lg font-bold">À très bientôt sur les courts !</p>
      </section>
      <section className="grid gap-3 rounded-lg bg-white p-4 shadow-sm">
        <h3 className="m-0 text-lg font-extrabold" style={{ color: NAVY, fontFamily: "inherit" }}>Récapitulatif</h3>
        <ul className="m-0 grid list-none gap-2 p-0">{done.snapshot.map((m, i) => { const f = cfg.formulas.find((x) => x.id === m.formulaId); const v = f?.variants.find((x) => x.id === m.variantId); const l = done.lines[i]; return (
          <li key={m.key} className="rounded border border-[#d3d9e6] p-3 text-sm"><b>{m.firstName} {m.lastName}</b> <span className="text-[#4a5468]">· inscription n° {done.ref}-{i + 1}</span><br />{f?.name} · {v?.label}{m.slots.length > 0 && <> · {slotLabels(f, m)}</>}
            {l.base > 0 && <div>{euro(l.base)}{l.percent ? <> − {l.percent} % famille = </> : " = "}<b>{euro(l.final)}</b></div>}</li>); })}</ul>
        {done.total > 0 && <p className="m-0">Total initial {euro(initial)} · réductions −{euro(initial - done.total)} · <b className="text-lg">À régler : {euro(done.total)}</b></p>}
        <p className="m-0 rounded bg-[#fff8d6] p-3 text-sm text-[#5c4300]"><b>Aucun paiement n'a été effectué.</b> Le règlement se fait directement avec le club, qui vous expliquera comment.</p>
        <div className="flex flex-wrap gap-2"><a className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-bold text-white" style={{ background: NAVY }} href={mailto}>✉️ M'envoyer ce récapitulatif par e-mail</a><button type="button" className="min-h-11 rounded-lg border-2 px-4 text-sm font-bold" style={{ borderColor: NAVY, color: NAVY }} onClick={() => window.print()}>🖨️ Imprimer</button></div>
        <p className="m-0 text-xs text-[#4a5468]">Garde ce numéro de dossier. Une erreur ? Écris au club en le donnant{cfg.contactEmail ? <> : <b>{cfg.contactEmail}</b></> : ""}.</p>
      </section>
    </div>
  );
}
