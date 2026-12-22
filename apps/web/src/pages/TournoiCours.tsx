import { useEffect, useRef, useState } from "react";
import { BackLink } from "../components/ui";
import markup from "../tournoi/markup.html?raw";

// Tournoi du cours (coach et professeurs) : le même assistant que l'aide au tournoi d'une animation, mais SANS animation du planning et SANS serveur :
// on écrit les prénoms, on choisit la façon de jouer et le nombre de terrains, et l'assistant donne l'ordre des matchs (le moins d'attente possible).
// Tout reste dans le navigateur de la personne (`localStorage`), rien n'est envoyé sur Internet.
type W = { __tournoiHost?: unknown };
const KEY = "cc-tournoi-cours-v1";
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export default function TournoiCours() {
  const [sure, setSure] = useState(false);
  const [saved, setSaved] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = `/tournoi/tournoi.css?v=${Date.now()}`; document.head.appendChild(css);
    const skin = document.createElement("link"); skin.rel = "stylesheet"; skin.href = `/tournoi/skin.css?v=${Date.now()}`; document.head.appendChild(skin);
    const now = new Date(); const m = Math.ceil(now.getMinutes() / 5) * 5; now.setMinutes(m, 0, 0);
    const day = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    (window as unknown as W).__tournoiHost = {
      initial: read(), title: "Tournoi du cours", dateLabel: day.replace(/^./, (c) => c.toUpperCase()), lite: true,
      start: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, avail: 1,
      save: (json: string) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => { try { localStorage.setItem(KEY, json); setSaved(true); } catch { setSaved(false); } }, 600); },
      scrollTop: () => window.scrollTo({ top: 0 }), ready: () => undefined,
    };
    const s = document.createElement("script"); s.src = `/tournoi/tournoi.js?v=${Date.now()}`; document.body.appendChild(s);
    return () => { window.clearTimeout(timer.current); s.remove(); css.remove(); skin.remove(); delete (window as unknown as W).__tournoiHost; document.body.removeAttribute("data-pr"); };
  }, []);

  const wipe = () => {
    if (!sure) { setSure(true); window.setTimeout(() => setSure(false), 6000); return; }
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    window.location.reload();
  };

  return (
    <div id="tournoi-fs" className="min-h-[70vh] bg-[#f6f2ea]">
      <h1 className="sr-only">Tournoi du cours</h1>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 py-2">
        <BackLink fallback="/progression">← Retour</BackLink>
        <p className="m-0 order-last basis-full text-center text-sm text-ink sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0">Tournoi du cours · prénoms seulement, gardés sur cet appareil</p>
        <p className="m-0 text-sm text-muted" role="status" aria-live="polite">{saved ? "✔ Enregistré sur cet appareil" : ""}</p>
        <button type="button" onClick={wipe} className={`rounded border px-3 py-1.5 text-sm font-semibold ${sure ? "border-[#b42318] bg-[#b42318] text-white" : "border-line bg-white text-ink hover:bg-sand"}`}>
          {sure ? "⚠️ Sûr ? Touche encore pour tout effacer" : "🗑️ Tout effacer et recommencer"}
        </button>
      </div>
      <div className="px-4 pb-6">
        <div id="tournoi-root" dangerouslySetInnerHTML={{ __html: markup }} />
      </div>
    </div>
  );
}
