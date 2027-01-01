import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { get, post } from "../api";
import { Notice, Skeleton } from "../components/ui";

// Disponibilités d'une équipe pour ses rencontres : page PUBLIQUE, sans compte. Le joueur écrit son prénom, touche oui / non / peut-être pour chaque match et envoie : c'est enregistré tout seul chez le capitaine.
type Match = { id: string; label: string; opp: string; home: boolean; place: string };
type Poll = { slug: string; title: string; sub: string; matches: Match[] };
type Ans = Record<string, "y" | "n" | "m">;
const CH: [("y" | "n" | "m"), string, string][] = [["y", "✅ Dispo", "border-[#2e7d4f] bg-[#dcefe2] text-[#17532f]"], ["n", "❌ Pas dispo", "border-[#b3261e] bg-[#f8dcd8] text-[#7d1a14]"], ["m", "❓ Peut\u2011être", "border-[#8a5a00] bg-[#fbf0d2] text-[#8a5a00]"]];

export default function DispoPublic() {
  const { slug = "" } = useParams();
  const KEY = `cc-dispo-${slug}`;
  const [poll, setPoll] = useState<Poll | null>(null); const [missing, setMissing] = useState(false);
  const [name, setName] = useState(""); const [ans, setAns] = useState<Ans>({});
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [sent, setSent] = useState(false);
  useEffect(() => {
    get<Poll>(`/dispo/${encodeURIComponent(slug)}`).then(setPoll).catch(() => setMissing(true));
    try { const s = JSON.parse(localStorage.getItem(KEY) || "{}"); if (typeof s.name === "string") setName(s.name.slice(0, 40)); if (s.ans && typeof s.ans === "object") setAns(s.ans); } catch { /* stockage indisponible */ }
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = (n: string, a: Ans) => { try { localStorage.setItem(KEY, JSON.stringify({ name: n, ans: a })); } catch { /* ignore */ } };
  if (missing) return <Notice eyebrow="Disponibilités" title="Page introuvable">Ce lien n'est pas correct. Demande-le de nouveau au capitaine.</Notice>;
  if (!poll) return <Skeleton />;
  const n = Object.keys(ans).length;
  const pick = (id: string, v: "y" | "n" | "m") => { const a = { ...ans }; if (a[id] === v) delete a[id]; else a[id] = v; setAns(a); keep(name, a); };
  const send = async () => {
    setErr(""); setBusy(true);
    try { await post(`/dispo/${encodeURIComponent(slug)}`, { name: name.trim(), answers: ans }); keep(name.trim(), ans); setSent(true); window.scrollTo(0, 0); }
    catch (e) { setErr(e instanceof Error ? e.message : "L'envoi n'a pas marché. Réessaie dans un instant."); }
    finally { setBusy(false); }
  };
  if (sent) return (
    <Notice eyebrow={poll.title} title={`Merci ${name.trim()} !`} action={<button type="button" className="btn-outline" onClick={() => setSent(false)}>Modifier mes réponses</button>}>
      Ta réponse est bien enregistrée : le capitaine la voit tout de suite. Tu as changé d'avis ? Reviens sur ce lien, modifie et renvoie : ta dernière réponse remplace la précédente.
    </Notice>
  );
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-muted">Tennis Club Houdan · {poll.sub}</p>
      <h1 className="mb-4 text-3xl font-semibold">Mes disponibilités<br /><span className="text-2xl">{poll.title}</span></h1>
      <div className="mb-4 rounded border border-line bg-paper p-4">
        <label htmlFor="dispo-prenom" className="mb-1 block font-semibold">Ton prénom</label>
        <input id="dispo-prenom" className="input" value={name} maxLength={40} autoComplete="given-name" placeholder="ex. Paul" onChange={(e) => { setName(e.target.value); keep(e.target.value, ans); }} />
        <p className="mt-2 text-sm text-muted">Pour chaque rencontre, touche ✅ si tu es dispo, ❌ si tu ne l'es pas, ❓ si tu ne sais pas encore (retouche le même bouton pour effacer). Puis touche « Envoyer » en bas.</p>
      </div>
      <ul className="grid gap-3">
        {poll.matches.map((m) => (
          <li key={m.id} className="rounded border border-line bg-paper p-4">
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-bold">{m.label}</p><p>contre {m.opp}</p></div>
              <span className={`shrink-0 rounded-sm px-2 py-0.5 text-xs font-bold text-white ${m.home ? "bg-[#2e7d4f]" : "bg-[#b8471f]"}`}>{m.home ? "À DOMICILE" : "DÉPLACEMENT"}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{m.home ? "À Houdan, chemin de Ronde" : `On se déplace : ${m.place}`}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {CH.map(([v, label, on]) => <button key={v} type="button" aria-pressed={ans[m.id] === v} onClick={() => pick(m.id, v)} className={`min-h-12 rounded border-2 px-1 py-2 text-sm font-semibold ${ans[m.id] === v ? on : "border-line bg-white text-ink"}`}>{label}</button>)}
            </div>
          </li>
        ))}
      </ul>
      {err && <p role="alert" className="mt-4 rounded bg-[#f8dcd8] p-3 font-semibold text-[#7d1a14]">{err}</p>}
      <div className="sticky bottom-0 -mx-4 mt-4 bg-ink px-4 py-3 max-md:bottom-16">
        <button type="button" className="btn-clay w-full" disabled={busy || !name.trim() || !n} onClick={send}>{busy ? "Envoi…" : !name.trim() ? "Écris d'abord ton prénom" : !n ? "Choisis au moins une réponse" : `Envoyer mes ${n} réponse${n > 1 ? "s" : ""}`}</button>
      </div>
      <p className="mt-3 text-sm text-muted">Seuls ton prénom et tes réponses sont enregistrés, et seul le capitaine les voit. Ils sont effacés au bout de 12 mois.</p>
    </div>
  );
}
