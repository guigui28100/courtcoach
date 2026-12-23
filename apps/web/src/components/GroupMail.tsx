import { useMemo, useState } from "react";
import { MailLinks } from "./MailParent";
import { slotLabel, type Group } from "../progression";

// « Prévenir le groupe par e-mail » (étape Groupe de « Mes cours ») : le site PRÉPARE le message, le prof l'envoie avec sa propre messagerie (rien n'est envoyé par le site).
// Les adresses des parents sont gardées dans le groupe, SANS nom d'enfant, visibles du seul prof ; elles passent en copie cachée pour que les familles ne voient pas les adresses des autres.
const SUBJECTS = [
  { k: "annule", t: "Cours annulé" },
  { k: "horaire", t: "Changement d'horaire ou de terrain" },
  { k: "rappel", t: "Rappel du cours" },
  { k: "info", t: "Une information" },
] as const;
type Subj = (typeof SUBJECTS)[number]["k"];

const EMAIL = /^[^\s@,;<>]{1,64}@[^\s@,;<>]{1,100}\.[a-z]{2,}$/i;
export const parseEmails = (text: string) => {
  const all = text.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  const ok: string[] = [], bad: string[] = [];
  for (const x of all) { if (EMAIL.test(x)) { if (!ok.includes(x)) ok.push(x); } else bad.push(x); }
  return { ok: ok.slice(0, 60), bad };
};

export function GroupMail({ g, upd }: { g: Group; upd: (p: Partial<Group>) => void }) {
  const [text, setText] = useState((g.emails || []).join("\n"));
  const [subj, setSubj] = useState<Subj>("annule");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const parsed = useMemo(() => parseEmails(text), [text]);
  const saved = g.emails || [];
  const dirty = parsed.ok.join("|") !== saved.join("|");
  const when = date ? new Date(date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "";
  const title = SUBJECTS.find((s) => s.k === subj)!.t;
  const slot = slotLabel(g);
  const first = subj === "annule" ? `Le cours du groupe « ${g.name} »${when ? " du " + when : ""} est annulé.`
    : subj === "horaire" ? `Le cours du groupe « ${g.name} »${when ? " du " + when : ""} change d'horaire ou de terrain.`
    : subj === "rappel" ? `Un rappel : le cours du groupe « ${g.name} » a lieu${when ? " le " + when : slot ? " : " + slot : ""}.`
    : `Une information concernant le groupe « ${g.name} ».`;
  const lines = ["Bonjour,", "", first, ...(note.trim() ? ["", note.trim()] : []), "", "Sportivement,", g.teacher?.trim() || "Le professeur du Tennis Club Houdan"];
  const subject = `TC Houdan · ${g.name} : ${title}`;

  return (
    <details className="rounded-xl border border-line bg-white p-4">
      <summary className="cursor-pointer font-bold">Prévenir le groupe par e-mail{saved.length ? ` (${saved.length} adresse${saved.length > 1 ? "s" : ""})` : ""}</summary>
      <div className="mt-3 grid gap-4">
        <p className="m-0 text-sm text-muted">Le site prépare le message ; c'est toi qui l'envoies avec ta messagerie. Les adresses sont mises en copie cachée : les familles ne voient pas les adresses des autres.</p>

        <div className="grid gap-1">
          <label htmlFor="gm-emails" className="font-bold">Adresses e-mail des parents</label>
          <textarea id="gm-emails" className="field min-h-24" value={text} placeholder={"parent1@exemple.fr\nparent2@exemple.fr"} onChange={(e) => setText(e.target.value)} />
          <small className="hint">Une par ligne, ou séparées par des virgules. Pas de nom d'enfant ici : seulement les adresses, gardées dans ce groupe et visibles de toi seul.</small>
          {parsed.bad.length > 0 && <small className="text-[#a33]" role="alert">À corriger : {parsed.bad.slice(0, 3).join(", ")}{parsed.bad.length > 3 ? "…" : ""} ne ressemble pas à une adresse.</small>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-outline btn-sm" disabled={!dirty || parsed.bad.length > 0} onClick={() => upd({ emails: parsed.ok })}>{dirty ? "Enregistrer les adresses" : "✔ Adresses enregistrées"}</button>
            <small className="hint">{parsed.ok.length} adresse{parsed.ok.length > 1 ? "s" : ""}</small>
          </div>
        </div>

        <div className="grid gap-2">
          <b>Que veux-tu dire ?</b>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sujet du message">
            {SUBJECTS.map((s) => <button key={s.k} type="button" aria-pressed={subj === s.k} className={subj === s.k ? "btn-ink btn-sm" : "btn-outline btn-sm"} onClick={() => setSubj(s.k)}>{s.t}</button>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">Date concernée (facultatif)<input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
          <label className="grid gap-1 text-sm">Un mot en plus (facultatif)<textarea className="field min-h-20" maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. Le cours est reporté au samedi à 10 h. Merci de prévenir si votre enfant ne peut pas venir." /></label>
        </div>

        <div className="rounded-lg border border-line bg-paper p-3 text-sm">
          <b>Aperçu</b>
          <p className="m-0 mt-1 text-muted">Objet : {subject}</p>
          <p className="m-0 mt-2 whitespace-pre-line">{lines.join("\n")}</p>
        </div>

        {parsed.ok.length === 0 && <p className="m-0 text-sm text-muted">Ajoute au moins une adresse pour que ta messagerie s'ouvre avec les destinataires. Sinon, copie le message et colle-le où tu veux.</p>}
        <MailLinks to="" bcc={parsed.ok.join(",")} subject={subject} lines={lines} />
      </div>
    </details>
  );
}
