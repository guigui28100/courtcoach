import { useCallback, useEffect, useMemo, useState } from "react";
import { del, get } from "../api";
import { Err, Page, PageHead, Skeleton } from "../components/ui";

// Disponibilités des joueurs pour les rencontres par équipes : le tableau se remplit tout seul quand les joueurs répondent (lien public). Réservé au coach.
type Match = { id: string; label: string; opp: string; home: boolean; place: string };
type Poll = { slug: string; title: string; sub: string; matches: Match[] };
type Row = { key: string; name: string; a: Record<string, "y" | "n" | "m">; t: string };
const SYM = { y: "✅", n: "❌", m: "❓" } as const;
const WORD = { y: "Dispo", n: "Pas dispo", m: "Peut-être" } as const;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const short = (l: string) => l.replace("Dimanche", "Dim.");

export default function Dispo() {
  const [polls, setPolls] = useState<{ slug: string; title: string; sub: string }[]>([]);
  const [slug, setSlug] = useState(""); const [data, setData] = useState<{ poll: Poll; rows: Row[] } | null>(null);
  const [err, setErr] = useState(""); const [msg, setMsg] = useState(""); const [players, setPlayers] = useState("");
  useEffect(() => { get<typeof polls>("/dispo").then((p) => { setPolls(p); setSlug((s) => s || p[0]?.slug || ""); }).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { try { setPlayers(localStorage.getItem(`cc-dispo-joueurs-${slug}`) || ""); } catch { setPlayers(""); } }, [slug]);
  const load = useCallback(() => { if (!slug) return; get<{ poll: Poll; rows: Row[] }>(`/dispo/${slug}/results`).then((d) => { setData(d); setErr(""); }).catch((e) => setErr(e.message)); }, [slug]);
  useEffect(() => { setData(null); load(); const iv = window.setInterval(() => { if (!document.hidden) load(); }, 30000); const vis = () => { if (!document.hidden) load(); }; document.addEventListener("visibilitychange", vis); return () => { window.clearInterval(iv); document.removeEventListener("visibilitychange", vis); }; }, [load]);

  const link = `${window.location.origin}/dispo/${slug}`;
  const expected = useMemo(() => players.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), [players]);
  const view = useMemo(() => {
    if (!data) return null;
    const spell = new Map(expected.map((n) => [norm(n), n])); const seen = new Set<string>();
    const rows = data.rows.map((r) => { seen.add(norm(r.name)); return { ...r, name: spell.get(norm(r.name)) || r.name, none: false }; });
    const noAns = expected.filter((n) => !seen.has(norm(n)));
    const all = [...rows, ...noAns.map((n) => ({ key: "", name: n, a: {} as Row["a"], t: "", none: true }))].sort((x, y) => x.name.localeCompare(y.name, "fr"));
    const M = data.poll.matches; const tot = M.map((m) => ({ y: rows.filter((r) => r.a[m.id] === "y").length, m: rows.filter((r) => r.a[m.id] === "m").length, n: rows.filter((r) => r.a[m.id] === "n").length }));
    const incomplete = all.filter((r) => Object.keys(r.a).length < M.length);
    const last = data.rows.map((r) => r.t).sort().pop() || "";
    return { all, tot, noAns, incomplete, last, answered: rows.length };
  }, [data, expected]);

  const copy = (t: string, ok: string) => { navigator.clipboard?.writeText(t).then(() => setMsg(ok), () => setMsg("Copie impossible : sélectionne le texte à la main.")); };
  const wa = (t: string) => window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, "_blank", "noopener");
  const csv = () => {
    if (!data || !view) return; const M = data.poll.matches;
    const q = (v: string | number) => { const s = String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const L = [["Joueur", ...M.map((m) => `${m.label} – ${m.opp} (${m.home ? "domicile" : "déplacement"})`), "Réponses"].map(q).join(";")];
    view.all.forEach((r) => L.push([r.name, ...M.map((m) => (r.a[m.id] ? WORD[r.a[m.id]] : "")), `${Object.keys(r.a).length}/${M.length}`].map(q).join(";")));
    (["y", "m", "n"] as const).forEach((k) => L.push([`Nombre « ${WORD[k]} »`, ...view.tot.map((t) => t[k]), ""].map(q).join(";")));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + L.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `Disponibilites_${slug}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); setMsg("Fichier téléchargé : ouvre-le avec Excel.");
  };
  const removeRow = async (r: { key: string; name: string }) => { if (!r.key || !window.confirm(`Effacer les réponses de ${r.name} ?`)) return; try { await del(`/dispo/${slug}/results/${encodeURIComponent(r.key)}`); load(); } catch (e) { setErr((e as Error).message); } };
  const clearAll = async () => { if (!window.confirm("Effacer TOUTES les réponses de cette équipe ? Les joueurs devront répondre de nouveau.")) return; try { await del(`/dispo/${slug}/results`); load(); setMsg("Toutes les réponses sont effacées."); } catch (e) { setErr((e as Error).message); } };
  const setP = (v: string) => { setPlayers(v); try { localStorage.setItem(`cc-dispo-joueurs-${slug}`, v); } catch { /* ignore */ } };
  const poll = data?.poll, title = poll ? `${poll.title}` : "";

  return (
    <>
      <PageHead eyebrow="Matchs par équipes" title="Disponibilités des joueurs" />
      <Page>
        <Err msg={err} />
        {polls.length > 1 && <div className="flex flex-wrap gap-2" role="tablist" aria-label="Équipe">{polls.map((p) => <button key={p.slug} type="button" role="tab" aria-selected={p.slug === slug} onClick={() => setSlug(p.slug)} className={p.slug === slug ? "btn-ink" : "btn-outline"}>{p.title}</button>)}</div>}
        {!data || !view || !poll ? <Skeleton lines={2} /> : (
          <>
            <section className="rounded border border-line bg-paper p-4">
              <h2 className="text-xl font-semibold">1 · Envoie ce lien aux joueurs</h2>
              <p className="mt-1 text-sm text-muted">Chaque joueur le touche, écrit son prénom, répond match par match et envoie : le tableau ci-dessous se remplit tout seul. Il n'a besoin d'aucun compte.</p>
              <p className="mt-2 break-all rounded bg-chalk p-3 font-mono text-sm">{link}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-clay" onClick={() => wa(`Bonjour, merci de donner vos disponibilités pour les rencontres ${title} (${poll.matches[0].label} → ${poll.matches[poll.matches.length - 1].label}) en touchant ce lien :\n${link}`)}>Envoyer le lien sur WhatsApp</button>
                <button type="button" className="btn-outline" onClick={() => copy(link, "Lien copié.")}>Copier le lien</button>
              </div>
            </section>
            <section className="rounded border border-line bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">2 · Le tableau de suivi</h2><button type="button" className="btn-outline" onClick={load}>Actualiser</button></div>
              <p className="mt-1 text-sm text-muted">{view.answered} joueur{view.answered > 1 ? "s ont" : " a"} répondu{expected.length ? ` sur ${expected.length} attendus` : ""}{view.last ? ` · dernière réponse : ${new Date(view.last).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""} · mis à jour tout seul toutes les 30 secondes.</p>
              {!data.rows.length && !expected.length ? <p className="mt-3 rounded bg-chalk p-4">Aucune réponse pour l'instant. Envoie le lien ci-dessus aux joueurs.</p> : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[560px] border-collapse text-sm">
                    <thead><tr><th className="sticky left-0 border border-line bg-ink p-2 text-left text-chalk">Joueur</th>{poll.matches.map((m) => <th key={m.id} className="border border-line bg-ink p-2 text-chalk">{short(m.label)}<span className="block text-xs font-normal opacity-80">{m.opp} · {m.home ? "dom." : "ext."}</span></th>)}<th className="border border-line bg-ink p-2 text-chalk">Réponses</th><th className="border border-line bg-ink p-2"><span className="sr-only">Effacer</span></th></tr></thead>
                    <tbody>{view.all.map((r) => (
                      <tr key={r.name}><td className="sticky left-0 border border-line bg-white p-2 font-semibold">{r.name}</td>
                        {poll.matches.map((m) => { const v = r.a[m.id]; return <td key={m.id} className={`border border-line p-2 text-center ${v === "y" ? "bg-[#dcefe2]" : v === "n" ? "bg-[#f8dcd8]" : v === "m" ? "bg-[#fbf0d2]" : "text-muted"}`} aria-label={v ? WORD[v] : "pas de réponse"}>{v ? SYM[v] : "—"}</td>; })}
                        <td className="border border-line p-2 text-center">{Object.keys(r.a).length} / {poll.matches.length}</td>
                        <td className="border border-line p-1 text-center">{r.key && <button type="button" className="px-2 py-1 text-muted hover:text-[#b3261e]" aria-label={`Effacer les réponses de ${r.name}`} onClick={() => removeRow(r)}>✕</button>}</td></tr>))}</tbody>
                    <tfoot><tr><td className="border border-line bg-chalk p-2 font-bold">Total</td>{view.tot.map((t, i) => <td key={i} className="border border-line bg-chalk p-2 text-center font-bold">✅ {t.y}<br />❓ {t.m}<br />❌ {t.n}</td>)}<td className="border border-line bg-chalk" colSpan={2} /></tr></tfoot>
                  </table>
                </div>)}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-ink" onClick={csv} disabled={!view.all.length}>Télécharger le fichier de suivi (Excel)</button>
                <button type="button" className="btn-outline" onClick={clearAll} disabled={!data.rows.length}>Effacer toutes les réponses</button>
              </div>
              {msg && <p className="mt-2 text-sm text-muted" role="status">{msg}</p>}
            </section>
            <section className="rounded border border-line bg-paper p-4">
              <h2 className="text-xl font-semibold">3 · Qui n'a pas tout rempli ?</h2>
              <label htmlFor="joueurs" className="mt-2 block text-sm font-semibold">La liste des joueurs de l'équipe (un prénom par ligne) <span className="font-normal text-muted">— facultatif, gardée seulement dans ce navigateur</span></label>
              <textarea id="joueurs" className="input mt-1" rows={4} value={players} onChange={(e) => setP(e.target.value)} placeholder={"Paul\nMarc\n…"} />
              <div className="mt-3">
                {!view.all.length ? <p className="text-sm text-muted">Écris la liste pour voir qui n'a pas répondu.</p> : !view.incomplete.length ? <p className="font-semibold text-[#2e7d4f]">Tout le monde a répondu à tous les matchs.</p> : (<>
                  {view.noAns.length > 0 && <p className="text-sm">Aucune réponse : {view.noAns.map((n) => <span key={n} className="mr-1 inline-block rounded-sm bg-[#fbf0d2] px-2 py-0.5 font-semibold text-[#8a5a00]">{n}</span>)}</p>}
                  {view.incomplete.filter((r) => !r.none).length > 0 && <p className="mt-1 text-sm">Réponse incomplète : {view.incomplete.filter((r) => !r.none).map((r) => <span key={r.name} className="mr-1 inline-block rounded-sm bg-[#fbf0d2] px-2 py-0.5 font-semibold text-[#8a5a00]">{r.name} ({Object.keys(r.a).length}/{poll.matches.length})</span>)}</p>}
                  <button type="button" className="btn-clay mt-3" onClick={() => wa(`Bonjour, il me manque les disponibilités de : ${view.incomplete.map((r) => r.name).join(", ")}.\nMerci de répondre avec ce lien :\n${link}`)}>Relancer sur WhatsApp</button>
                </>)}
              </div>
            </section>
          </>)}
      </Page>
    </>
  );
}
