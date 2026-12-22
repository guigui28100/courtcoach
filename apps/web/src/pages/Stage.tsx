import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Page, PageHead } from "../components/ui";
import { api, put } from "../api";
import { PrintHost } from "../components/ProgressionViews";
import { applyLegacyState, parseClickable, parseStageXlsx, StagePerson } from "../stage/stageParse";

// Présence d'un stage : gardée dans ce navigateur ET sur le serveur du club (coach seul), pour retrouver les mêmes données sur le téléphone et l'ordinateur ; la modification la plus récente gagne.
type St = { people: StagePerson[]; days: string[]; title: string; pres: Record<string, 1>; paid: Record<string, 1>; notes: Record<string, string>; t: number };
const KEY = "cc-stage-v1";
const EMPTY: St = { people: [], days: [], title: "Stage", pres: {}, paid: {}, notes: {}, t: 0 };
const load = (): St => { try { const v = localStorage.getItem(KEY); if (v) return { ...EMPTY, ...JSON.parse(v) }; } catch { /* ignore */ } return EMPTY; };
const DOW = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const MON = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const dObj = (iso: string) => new Date(iso + "T12:00:00");
const dLong = (iso: string) => { const d = dObj(iso); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
const dFull = (iso: string) => { const d = dObj(iso); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const dShort = (iso: string) => { const d = dObj(iso); return `${DOW[d.getDay()].slice(0, 3)} ${d.getDate()}`; };
const SLOT_COL = ["#1f5aa6", "#7a3fa0", "#1f7a45", "#8a5a1a"];
const kk = (p: StagePerson, d: string, x: string) => `${p.id}|${d}|${x}`;

export default function StagePage() {
  const [S, setS] = useState<St>(load);
  const [type, setType] = useState<"child" | "adult">("child");
  const [day, setDay] = useState<string>("");
  const [msg, setMsg] = useState("");
  const [print, setPrint] = useState<ReactNode[] | null>(null);
  const [which, setWhich] = useState<"child" | "adult" | "all">("all");
  const [sync, setSync] = useState<"" | "ok" | "wait" | "off">("");
  const [why, setWhy] = useState("");
  const ref = useRef<St>(S); const timer = useRef<number | undefined>(undefined);
  const store = (n: St) => { ref.current = n; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { setMsg("Le navigateur refuse d'enregistrer : garde cette page ouverte."); } };
  const push = async () => { timer.current = undefined; try { setSync("wait"); await put("/club/stage", { data: ref.current }); setSync("ok"); setWhy(""); } catch (e) { setSync("off"); setWhy((e as Error).message); } };
  const up = (f: (s: St) => St) => { const n = { ...f(ref.current), t: Date.now() }; store(n); setS(n); window.clearTimeout(timer.current); timer.current = window.setTimeout(push, 1200); };
  // Au départ, au retour sur la page et toutes les 30 s : on prend la version du serveur si elle est plus récente, sinon on envoie la nôtre
  const pull = async () => {
    try {
      const r = await api<{ data: St | null }>("/club/stage");
      const mine = ref.current;
      if (r.data && r.data.t > mine.t) { const n = { ...EMPTY, ...r.data }; store(n); setS(n); setSync("ok"); }
      else if (mine.t > (r.data?.t ?? 0)) await push();
      else setSync("ok");
    } catch (e) { setSync("off"); setWhy((e as Error).message); }
  };
  useEffect(() => {
    pull(); const iv = window.setInterval(() => { if (!timer.current && !document.hidden) pull(); }, 30000);
    const vis = () => { if (!document.hidden && !timer.current) pull(); }; document.addEventListener("visibilitychange", vis); window.addEventListener("focus", vis);
    return () => { window.clearInterval(iv); document.removeEventListener("visibilitychange", vis); window.removeEventListener("focus", vis); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!day && S.days.length) setDay(S.days[0]); }, [S.days, day]);

  const importFile = async (f: File | undefined) => {
    if (!f) return; setMsg("Lecture du fichier…");
    try {
      const r = await parseStageXlsx(await f.arrayBuffer());
      if (!r.people.length) { setMsg("Aucune inscription « Validée » trouvée dans ce fichier."); return; }
      up(() => ({ ...EMPTY, people: r.people, days: r.days, title: r.title })); setDay(r.days[0] || ""); setMsg(`✔ ${r.people.length} personnes importées.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Fichier illisible."); }
  };
  // Sauvegarde complète (un seul fichier) à envoyer sur un autre appareil, par exemple le téléphone.
  const saveBackup = () => {
    const blob = new Blob([JSON.stringify({ app: "cc-stage", v: 1, state: S })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `presences-stage-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg("✔ Sauvegarde téléchargée : envoie-la sur ton téléphone, puis « Reprendre une sauvegarde » là-bas.");
  };
  // Reprise du fichier « cliquable » (.html) et, si tu l'as, de sa sauvegarde (.json) : on peut choisir les deux d'un coup.
  const importClickable = async (files: FileList | null) => {
    if (!files || !files.length) return; setMsg("Lecture du fichier…");
    try {
      const list = Array.from(files);
      const html = list.find((f) => /\.html?$/i.test(f.name)), json = list.find((f) => /\.json$/i.test(f.name));
      if (!html && json) {
        let o: { app?: string; state?: St } | null = null;
        try { o = JSON.parse(await json.text()); } catch { /* ignore */ }
        if (o && o.app === "cc-stage" && o.state && Array.isArray(o.state.people)) {
          const st = o.state; up(() => ({ ...EMPTY, ...st })); setDay(st.days?.[0] || ""); setMsg(`✔ Sauvegarde reprise : ${st.people.length} personnes avec leurs présences, paiements et remarques.`); return;
        }
      }
      if (!html) { setMsg("Choisis aussi le fichier .html du stage (avec la sauvegarde .json si tu en as une)."); return; }
      const r = parseClickable(await html.text());
      let state = r.state;
      if (json) { try { state = JSON.parse(await json.text()); } catch { setMsg("La sauvegarde .json n'est pas lisible."); return; } }
      const x = applyLegacyState(r.people, r.dayMap, state);
      up(() => ({ ...EMPTY, people: x.people, days: r.days, title: r.title, pres: x.pres, paid: x.paid, notes: x.notes }));
      setDay(r.days[0] || ""); setMsg(`✔ ${x.people.length} personnes reprises avec leurs présences, paiements et remarques.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "Fichier illisible."); }
  };
  const L = useMemo(() => S.people.filter((p) => p.type === type && p.days[day]), [S.people, type, day]);
  const toggle = (obj: "pres" | "paid", key: string) => up((s) => { const o = { ...s[obj] }; if (o[key]) delete o[key]; else o[key] = 1; return { ...s, [obj]: o }; });
  const addOnSite = (slot: string) => {
    const nom = window.prompt("Nom et prénom de la personne ajoutée sur place :"); if (!nom) return;
    let part: "J" | "PM" = "J"; if (type === "child" && !window.confirm("Présent toute la journée ?\nOK = journée · Annuler = après-midi seulement")) part = "PM";
    up((s) => ({ ...s, people: [...s.people, { id: "x" + Date.now(), type, nom, pre: "", age: null, niv: "", cl: "", tel: "", prix: null, slot, days: { [day]: part }, extra: true }] }));
  };
  const removePerson = (p: StagePerson) => {
    if (!window.confirm(`Retirer ${[p.pre, p.nom].filter(Boolean).join(" ")} pour le ${dLong(day)} seulement ?\nLes présences et remarques de CE jour seront effacées. Les autres jours ne changent pas.`)) return;
    up((s) => {
      const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith(`${p.id}|${day}`)));
      const people = s.people.map((x) => { if (x.id !== p.id) return x; const days = { ...x.days }; delete days[day]; return { ...x, days }; }).filter((x) => Object.keys(x.days).length > 0);
      return { ...s, people, pres: keep(s.pres) as Record<string, 1>, notes: keep(s.notes) };
    });
  };
  const slots = useMemo(() => Array.from(new Set(S.people.filter((p) => p.type === "adult").map((p) => p.slot))).sort(), [S.people]);

  const generate = (w: "child" | "adult" | "all") => {
    setWhich(w); const pages: ReactNode[] = [];
    for (const d of S.days) { if (w !== "adult") pages.push(<ChildSheet key={"c" + d} S={S} d={d} />); if (w !== "child") pages.push(<AdultSheet key={"a" + d} S={S} d={d} slots={slots} />); }
    setPrint(pages);
  };

  return (
    <>
      <PageHead eyebrow="Club" title="Stage · présences" icon="" />
      {sync && <p className="m-0 mb-3 text-sm text-muted print:hidden" role="status">{sync === "ok" ? "☁️ Synchronisé : tu retrouves les mêmes données sur ton téléphone et ton ordinateur." : sync === "wait" ? "⏳ Envoi en cours…" : "⚠️ Envoi impossible" + (why ? " (« " + why + " »)" : "") + " : tes données sont gardées sur cet appareil."}{" "}<span>Sur cet appareil : {S.people.length} personnes, dernière modification {S.t ? new Date(S.t).toLocaleString("fr-FR") : "aucune"}. </span><button type="button" className="btn-outline btn-sm bg-white hover:bg-ink hover:text-white" onClick={() => { window.clearTimeout(timer.current); timer.current = undefined; pull(); }}>Synchroniser maintenant</button></p>}
      <Page>
        <p className="mb-4 rounded-sm border border-line bg-white p-3 text-sm text-muted">
          Les noms, âges et téléphones restent <b>uniquement dans ce navigateur</b> : rien n'est envoyé sur Internet ni enregistré sur le serveur. Ils sont effacés quand tu appuies sur « Tout effacer ».
        </p>
        {!S.people.length ? (
          <div className="rounded-sm border border-line bg-white p-5">
            <h2 className="font-serif text-xl">Importer les inscriptions</h2>
            <p className="mt-1 text-sm text-muted">Choisis le fichier Excel (.xlsx) exporté de ta plateforme d'inscriptions. Seules les inscriptions « Validée » sont reprises.</p>
            <label className="btn-clay mt-3 inline-block cursor-pointer">Choisir le fichier Excel<input type="file" accept=".xlsx" hidden onChange={(e) => importFile(e.target.files?.[0])} /></label>
            <label className="btn-outline mt-3 ml-2 inline-block cursor-pointer">Reprendre une sauvegarde ou le fichier cliquable<input type="file" accept=".html,.htm,.json,application/json,text/html" multiple hidden onChange={(e) => { importClickable(e.target.files); e.target.value = ""; }} /></label>
            {msg && <p className="mt-3 text-sm" role="status">{msg}</p>}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {(["child", "adult"] as const).map((t) => <button key={t} onClick={() => setType(t)} className={`btn-outline ${type === t ? "!bg-ink !text-white" : ""}`}>{t === "child" ? "Enfants" : "Adultes"}</button>)}
              <span className="mx-1 w-px bg-line" />
              {S.days.map((d) => <button key={d} onClick={() => setDay(d)} className={`btn-outline ${day === d ? "!bg-ink !text-white" : ""}`}>{dShort(d)}</button>)}
            </div>
            <h2 className="mt-4 font-serif text-xl">{S.title} · {type === "child" ? "enfants" : "adultes"} · {day && dLong(day)}</h2>
            <Summary S={S} L={L} type={type} d={day} />
            <div className="mt-3 space-y-3">
              {type === "child"
                ? [...L].sort((a, b) => Number(a.days[day] !== "J") - Number(b.days[day] !== "J") || a.nom.localeCompare(b.nom)).map((p) => <Row key={p.id} p={p} d={day} S={S} toggle={toggle} up={up} onRemove={removePerson} />)
                : slots.map((s, i) => { const G = L.filter((p) => p.slot === s).sort((a, b) => a.nom.localeCompare(b.nom)); return (
                  <div key={s}><div className="mb-2 flex justify-between rounded-sm px-3 py-2 font-semibold text-white" style={{ background: SLOT_COL[i % 4] }}><span>Créneau {s || "—"}</span><span>{G.filter((p) => S.pres[kk(p, day, "p")]).length} / {G.length}</span></div>
                    <div className="space-y-3">{G.map((p) => <Row key={p.id} p={p} d={day} S={S} toggle={toggle} up={up} slots={slots} onRemove={removePerson} />)}</div>
                    <button className="btn-outline mt-2 w-full" onClick={() => addOnSite(s)}>＋ Ajouter un adulte à ce créneau</button></div>); })}
              {type === "child" && <button className="btn-outline w-full" onClick={() => addOnSite("")}>＋ Ajouter un enfant sur place</button>}
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <b className="mr-2">Feuilles de présence remplies :</b>
              <button className="btn-clay" onClick={() => generate("child")}>Enfants</button>
              <button className="btn-clay" onClick={() => generate("adult")}>Adultes</button>
              <button className="btn-clay" onClick={() => generate("all")}>Les deux</button>
              <span className="text-xs text-muted">Dans la fenêtre d'impression, choisis « Enregistrer en PDF » ou ton imprimante.</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <button className="btn-clay" onClick={saveBackup}>💾 Télécharger une sauvegarde</button>
              <label className="btn-outline cursor-pointer">Reprendre une sauvegarde<input type="file" accept=".html,.htm,.json" multiple hidden onChange={(e) => { importClickable(e.target.files); e.target.value = ""; }} /></label>
              <label className="btn-outline cursor-pointer">Importer un autre fichier<input type="file" accept=".xlsx" hidden onChange={(e) => importFile(e.target.files?.[0])} /></label>
              <button className="btn-outline" onClick={() => { if (window.confirm("Tout effacer (inscriptions, présences, paiements, remarques) ?")) { up(() => EMPTY); try { localStorage.removeItem(KEY); } catch { /* ignore */ } setDay(""); } }}>Tout effacer</button>
              {msg && <span role="status" className="self-center text-muted">{msg}</span>}
            </div>
          </>
        )}
      </Page>
      <PrintHost pages={print} onDone={() => setPrint(null)} />
      <span hidden>{which}</span>
    </>
  );
}

function Summary({ S, L, type, d }: { S: St; L: StagePerson[]; type: "child" | "adult"; d: string }) {
  const paid = L.filter((p) => S.paid[p.id]).length;
  const chip = (n: string, l: string) => <div className="rounded-sm border border-line bg-white px-3 py-2 text-sm"><b className="block text-xl">{n}</b>{l}</div>;
  if (type === "adult") return <div className="mt-2 flex flex-wrap gap-2">{chip(`${L.filter((p) => S.pres[kk(p, d, "p")]).length} / ${L.length}`, "présents")}{chip(`${paid} / ${L.length}`, "stage payé")}</div>;
  const M = L.filter((p) => p.days[d] === "J");
  return <div className="mt-2 flex flex-wrap gap-2">{chip(`${M.filter((p) => S.pres[kk(p, d, "m")]).length} / ${M.length}`, "le matin")}{chip(`${L.filter((p) => S.pres[kk(p, d, "a")]).length} / ${L.length}`, "l'après-midi")}{chip(`${paid} / ${L.length}`, "stage payé")}</div>;
}

const Btn = ({ on, off, k, o, children, toggle }: { on: boolean; off?: boolean; k: string; o: "pres" | "paid"; children: ReactNode; toggle: (o: "pres" | "paid", k: string) => void }) => (
  <button disabled={off} onClick={() => toggle(o, k)} aria-pressed={on} className={`flex min-w-[104px] flex-1 items-center justify-center gap-2 rounded-sm border-2 px-2 py-3 font-semibold ${off ? "cursor-not-allowed border-line bg-sand text-stone" : on ? "border-[#1f7a45] bg-[#1f7a45] text-white" : "border-ink bg-white"}`}>
      <span className={`inline-flex h-6 w-6 items-center justify-center rounded-sm border-2 text-sm ${on ? "border-white bg-white text-[#1f7a45]" : "border-current"}`}>{on ? "✓" : ""}</span>{children}</button>);

function Row({ p, d, S, toggle, up, slots, onRemove }: { onRemove: (p: StagePerson) => void; slots?: string[]; p: StagePerson; d: string; S: St; toggle: (o: "pres" | "paid", k: string) => void; up: (f: (s: St) => St) => void }) {
  const half = p.days[d] === "PM";
  return (
    <div className={`rounded-sm border p-3 ${half ? "border-champagne bg-champagne-soft" : "border-line bg-white"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div><b className="text-lg">{p.nom}</b> {p.pre}{half && <span className="ml-2 rounded-sm bg-ink px-2 py-0.5 text-xs text-white">Après-midi seulement</span>}
          <div className="text-sm text-muted">{[p.age ? `${p.age} ans` : "", p.niv && `balle ${p.niv}`, p.cl && `classement ${p.cl}`].filter(Boolean).join(" · ")}</div></div>
        {p.tel && <a className="text-sm font-semibold text-ink underline" href={`tel:${p.tel}`}>{p.tel}</a>}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {p.type === "child" ? <><Btn toggle={toggle} on={!half && !!S.pres[kk(p, d, "m")]} off={half} k={kk(p, d, "m")} o="pres">Matin</Btn><Btn toggle={toggle} on={!!S.pres[kk(p, d, "a")]} k={kk(p, d, "a")} o="pres">Après-midi</Btn></> : <Btn toggle={toggle} on={!!S.pres[kk(p, d, "p")]} k={kk(p, d, "p")} o="pres">Présent</Btn>}
        <Btn toggle={toggle} on={!!S.paid[p.id]} k={p.id} o="paid">Payé{p.prix ? ` · ${p.prix} €` : ""}</Btn>
      </div>
      {p.type === "adult" && slots && slots.length > 1 && <label className="mt-2 flex items-center gap-2 text-sm text-muted">Créneau :
        <select className="rounded-sm border border-line bg-white p-1" value={p.slot} onChange={(e) => { const v = e.target.value; up((s) => ({ ...s, people: s.people.map((x) => (x.id === p.id ? { ...x, slot: v } : x)) })); }}>{slots.map((x) => <option key={x}>{x}</option>)}</select></label>}
      <div className="mt-2 flex items-center gap-2">
      <input className="w-full rounded-sm border border-line bg-white p-2 text-sm" placeholder="Remarques (retard, départ anticipé…)" aria-label={`Remarques pour ${p.nom}`} value={S.notes[`${p.id}|${d}`] || ""} onChange={(e) => { const v = e.target.value; up((s) => ({ ...s, notes: { ...s.notes, [`${p.id}|${d}`]: v } })); }} />
      <button type="button" className="btn-outline shrink-0 whitespace-nowrap text-sm" onClick={() => onRemove(p)} aria-label={`Retirer ${p.nom} de ce jour`}>Retirer ce jour</button>
      </div>
    </div>
  );
}

const Cb = ({ on }: { on?: boolean }) => <i className={`cb${on ? " on" : ""}`}>{on ? "✔" : ""}</i>;
function Head({ title, sub, d, color }: { title: string; sub: string; d: string; color: string }) {
  return <div className="top" style={{ ["--c" as string]: color }}><div className="logo"><i /></div><div><div className="sub">{sub}</div><h1>{title}</h1></div><div className="day"><b>{DOW[dObj(d).getDay()]}</b><span>{dFull(d)}</span></div></div>;
}
function ChildSheet({ S, d }: { S: St; d: string }) {
  const L = S.people.filter((p) => p.type === "child" && p.days[d]).sort((a, b) => Number(a.days[d] !== "J") - Number(b.days[d] !== "J") || Number(!!a.extra) - Number(!!b.extra) || a.nom.localeCompare(b.nom));
  const nJ = L.filter((p) => p.days[d] === "J").length, mp = L.filter((p) => p.days[d] === "J" && S.pres[kk(p, d, "m")]).length, ap = L.filter((p) => S.pres[kk(p, d, "a")]).length;
  const blanks = Math.max(1, 3 - L.filter((p) => p.extra).length);
  return (
    <section className="stg-page" style={{ ["--c" as string]: "#c4532a" }}>
      <Head title="Présence · ENFANTS" sub={`TENNIS CLUB HOUDAN · ${S.title.toUpperCase()}`} d={d} color="#c4532a" />
      <div className="info"><div className="box"><small>ATTENDUS LE MATIN</small><b>{nJ} enfant{nJ > 1 ? "s" : ""}</b></div><div className="box"><small>ATTENDUS L’APRÈS-MIDI</small><b>{L.length} enfant{L.length > 1 ? "s" : ""}</b></div><div className="box"><small>ENSEIGNANT</small><i className="line" /></div></div>
      <div className="how"><b>Comment faire ?</b><ul><li>Case cochée <b>✔</b> = l’enfant est arrivé : une case le matin, une l’après-midi.</li><li><b>Case grisée</b> = pas attendu à ce moment-là. Étiquette <b>APRÈS-MIDI</b> = pas le matin.</li><li><b>Stage</b> = prix du stage. <b>Payé</b> vaut pour toute la semaine.</li></ul></div>
      <table><colgroup><col style={{ width: "7mm" }} /><col style={{ width: "56mm" }} /><col style={{ width: "17mm" }} /><col style={{ width: "13mm" }} /><col style={{ width: "18mm" }} /><col style={{ width: "15mm" }} /><col style={{ width: "12mm" }} /><col style={{ width: "25mm" }} /><col /></colgroup>
        <thead><tr><th className="c">N°</th><th>Nom et prénom</th><th className="c">Âge</th><th className="c">Matin</th><th className="c">Après-midi</th><th className="c">Stage</th><th className="c">Payé</th><th>Tél. parent</th><th>Remarques</th></tr></thead>
        <tbody>
          {L.map((p, i) => { const half = p.days[d] === "PM"; return (
            <tr key={p.id} className={half ? "half" : ""}><td className="n">{i + 1}</td><td className="nm"><b>{p.nom}</b> <span>{p.pre}</span>{half && <><br /><span className="tag">APRÈS-MIDI</span></>}</td>
              <td className="c">{p.age ? `${p.age} ans` : ""}{p.niv && <><br /><small>balle {p.niv.toLowerCase()}</small></>}</td>
              <td className={`c ${half ? "off" : ""}`}>{half ? "" : <Cb on={!!S.pres[kk(p, d, "m")]} />}</td><td className="c"><Cb on={!!S.pres[kk(p, d, "a")]} /></td>
              <td className="c"><b>{p.prix ? `${p.prix} €` : ""}</b></td><td className="c"><Cb on={!!S.paid[p.id]} /></td><td className="tel">{p.tel}</td><td className="rem">{S.notes[`${p.id}|${d}`] || ""}</td></tr>); })}
          {Array.from({ length: blanks }, (_, j) => <tr key={"b" + j} className="blank"><td className="n">{L.length + j + 1}</td><td className="nm" /><td /><td className="c"><Cb /></td><td className="c"><Cb /></td><td /><td className="c"><Cb /></td><td /><td /></tr>)}
        </tbody></table>
      <div className="tot">Total présents :<span>Matin <em>{mp}</em></span><span>Après-midi <em>{ap}</em></span></div>
      <div className="foot"><span>Fiche à rendre au responsable du club en fin de journée.</span><span>{dLong(d)}</span></div>
    </section>
  );
}
function AdultSheet({ S, d, slots }: { S: St; d: string; slots: string[] }) {
  const L = S.people.filter((p) => p.type === "adult" && p.days[d]); let n = 0;
  const groups = slots.map((s, i) => ({ s, col: SLOT_COL[i % 4], G: L.filter((p) => p.slot === s).sort((a, b) => Number(!!a.extra) - Number(!!b.extra) || a.nom.localeCompare(b.nom)) }));
  return (
    <section className="stg-page adult" style={{ ["--c" as string]: "#1f5aa6" }}>
      <Head title="Présence · ADULTES" sub={`TENNIS CLUB HOUDAN · ${S.title.toUpperCase()}`} d={d} color="#1f5aa6" />
      <div className="info">{groups.map((g) => <div key={g.s} className="box" style={{ borderColor: g.col }}><small>CRÉNEAU {g.s.toUpperCase()}</small><b>{g.G.length} adulte{g.G.length > 1 ? "s" : ""}</b></div>)}<div className="box"><small>ENSEIGNANT</small><i className="line" /></div></div>
      <div className="how"><b>Comment faire ?</b><ul><li>Cherche le <b>créneau</b> de la personne (bandeau de couleur) : case cochée <b>✔</b> = présent.</li><li><b>Stage</b> = prix du stage. <b>Payé</b> vaut pour toute la semaine.</li></ul></div>
      <table><colgroup><col style={{ width: "8mm" }} /><col style={{ width: "62mm" }} /><col style={{ width: "22mm" }} /><col style={{ width: "18mm" }} /><col style={{ width: "17mm" }} /><col style={{ width: "15mm" }} /><col /></colgroup>
        <thead><tr><th className="c">N°</th><th>Nom et prénom</th><th className="c">Classement</th><th className="c">Présent</th><th className="c">Stage</th><th className="c">Payé</th><th>Remarques</th></tr></thead>
        <tbody>
          {groups.map((g) => (<FragmentRows key={g.s}>
            <tr className="grp"><td colSpan={7} style={{ background: g.col }}>CRÉNEAU {g.s.toUpperCase()} · <span>{g.G.length} adulte{g.G.length > 1 ? "s" : ""}</span></td></tr>
            {g.G.map((p) => { n++; return <tr key={p.id}><td className="n">{n}</td><td className="nm"><b>{p.nom}</b> <span>{p.pre}</span></td><td className="c">{p.cl || "–"}</td><td className="c"><Cb on={!!S.pres[kk(p, d, "p")]} /></td><td className="c"><b>{p.prix ? `${p.prix} €` : ""}</b></td><td className="c"><Cb on={!!S.paid[p.id]} /></td><td className="rem">{S.notes[`${p.id}|${d}`] || ""}</td></tr>; })}
            {!g.G.some((p) => p.extra) && (() => { n++; return <tr className="blank"><td className="n">{n}</td><td className="nm" /><td /><td className="c"><Cb /></td><td /><td className="c"><Cb /></td><td /></tr>; })()}
          </FragmentRows>))}
        </tbody></table>
      <div className="tot">Total présents :{groups.map((g) => <span key={g.s}>{g.s} <em>{g.G.filter((p) => S.pres[kk(p, d, "p")]).length}</em></span>)}</div>
      <div className="foot"><span>Fiche à rendre au responsable du club en fin de journée.</span><span>{dLong(d)}</span></div>
    </section>
  );
}
const FragmentRows = ({ children }: { children: ReactNode }) => <>{children}</>;
