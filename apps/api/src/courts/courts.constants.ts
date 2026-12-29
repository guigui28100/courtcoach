// Réservation des terrains par les adhérents. Tout est calculé ici : le site ne fait qu'afficher.
export const COURTS = [1, 2, 3, 4]; // 1 et 2 : terre battue couverte ; 3 et 4 : dur couvert
export const OPEN_MIN = 9 * 60; // les terrains se réservent de 9 h
export const CLOSE_MIN = 22 * 60; // à 22 h
export const SLOT_MIN = 60; // par tranches d'une heure
export const HORIZON_DAYS = 4; // on réserve au plus 4 jours à l'avance
export const GUEST_FEE = 10; // joueur extérieur au club : 10 €, réglés au club (aucun paiement sur le site)
export const DEFAULT_SETTINGS = { lessonCourts: [3, 4] as number[], coursesInHolidays: false };
// Moments des événements du planning du club → heures
export const BAND_HOURS: Record<string, [number, number]> = { MATIN: [OPEN_MIN, 12 * 60], APRES_MIDI: [12 * 60, 18 * 60], SOIR: [18 * 60, CLOSE_MIN] };
export const EVENT_LABEL: Record<string, string> = {
  TOURNOI: "Tournoi", ANIMATION: "Animation", EQUIPES: "Match par équipes", BULLE: "Bulle", BULLE_MONTAGE: "Montage de la bulle", BULLE_DEMONTAGE: "Démontage de la bulle",
  BULLE_MONTAGE_TB: "Montage de la bulle", BULLE_MONTAGE_QUICK: "Montage de la bulle", BULLE_DEMONTAGE_TB: "Démontage de la bulle", BULLE_DEMONTAGE_QUICK: "Démontage de la bulle",
  MAINT_BULLE_TB: "Maintenance de la bulle", MAINT_BULLE_QUICK: "Maintenance de la bulle", TERRE_BATTUE: "Réfection de la terre battue", STAGE_ENFANTS: "Stage enfants", STAGE_ADULTES: "Stage adultes",
  INSCRIPTIONS: "Journée d'inscriptions", FETE: "Fête du club", FETE_ECOLE: "Fête de l'école de tennis", JUMELAGE: "Jumelage", JOURNEE_JEU: "Journée jeu et matchs", AG: "Assemblée générale", AGE: "Assemblée générale extraordinaire", AUTRE: "Événement du club",
};
export interface Block { court: number; start: number; end: number; kind: "COURS" | "EVENEMENT" | "PARTICULIER"; reason: string }
