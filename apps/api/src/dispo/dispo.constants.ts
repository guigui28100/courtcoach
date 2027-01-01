// Sondages de disponibilité des joueurs pour les rencontres par équipes (données de la fédération : aucune donnée de joueur ici).
export interface PollMatch { id: string; label: string; opp: string; home: boolean; place: string }
export interface Poll { slug: string; title: string; sub: string; matches: PollMatch[] }
const M = (id: string, label: string, opp: string, home: boolean, place = ""): PollMatch => ({ id, label, opp, home, place });
export const POLLS: Record<string, Poll> = {
  "35m1": { slug: "35m1", title: "+35 ans messieurs · Équipe 1", sub: "Excellence · poule C", matches: [
    M("2027-01-10", "Dimanche 10 janvier", "TC Élancourt", true),
    M("2027-01-17", "Dimanche 17 janvier", "TC Maurepas", false, "31 bis rue de Chevreuse, 78310 Maurepas"),
    M("2027-01-24", "Dimanche 24 janvier", "CO Gargenville", false, "Rue André Samitier, 78440 Gargenville"),
    M("2027-01-31", "Dimanche 31 janvier", "AS Minorange", true),
    M("2027-02-28", "Dimanche 28 février", "TC Maule", false, "Stade du Radet, route du Radet, 78580 Maule"),
  ] },
  "35m2": { slug: "35m2", title: "+35 ans messieurs · Équipe 2", sub: "4e division · poule F", matches: [
    M("2027-03-07", "Dimanche 7 mars", "TC Montfort-l'Amaury", true),
    M("2027-03-14", "Dimanche 14 mars", "TC Ablis", false, "Rue de la Libération, 78660 Ablis"),
    M("2027-03-21", "Dimanche 21 mars", "ES Le Perray-en-Yvelines", true),
    M("2027-03-28", "Dimanche 28 mars", "TC Auffargis", false, "35 rue des Vaux de Cernay, 78610 Auffargis"),
    M("2027-04-04", "Dimanche 4 avril", "USY La Queue-lez-Yvelines", true),
  ] },
};
export const MAX_PLAYERS = 60;
