# Registre des traitements de données – Tennis Club Houdan (CourtCoach)

> Document pour toi, coach, et pour le président du club (responsable légal). Brouillon préparé à partir du fonctionnement réel de l'application. À relire, compléter (surlignés ⚠️) et conserver : la CNIL le demande en cas de contrôle. Modèle officiel : cnil.fr, rubrique « registre des activités de traitement ».

**Responsable du traitement** : Tennis Club Houdan, représenté par son président ⚠️ (nom). **Référent données au club** : ⚠️ (nom). **Contact** : ⚠️ (e-mail du club).
**Hébergement** : site et serveur sur Vercel, base de données Neon (PostgreSQL) ⚠️ à confirmer : région Europe pour la base **et** pour les fonctions, contrat de sous-traitance (DPA) accepté.

| Traitement | Pourquoi (finalité) | Qui est concerné | Données | Qui y accède | Combien de temps | Base légale |
|---|---|---|---|---|---|---|
| Comptes adhérents adultes (demandes de coaching) | Recevoir et traiter des demandes de cours, analyser des vidéos | Adultes du club | E-mail, prénom, nom, année de naissance, classement ou niveau, téléphone (facultatifs), mot de passe chiffré, demandes, vidéos et analyses | Le coach et la personne | Tant que le compte existe ; vidéos 12 mois | Consentement |
| Choix d'un professeur et tarif d'un cours particulier (donnés par l'adulte) | Adresser la demande au professeur choisi, calculer le tarif (40 € adhérent TC Houdan déclaré, 50 € sinon ; règlement direct avec le professeur) | Adultes | Professeur choisi, tarif, « adhérent » déclaré, nom / âge / niveau / téléphone vus du professeur | Le professeur choisi et le coach | Effacé avec le compte de l'adulte ; les demandes de cours (partenaire d'un cours à deux compris) sont effacées automatiquement 12 mois après le cours | Consentement de l'adulte |
| Fiche d'un professeur de cours particuliers (saisie par lui) | Présenter les professeurs aux adultes | Professeurs (comptes créés par le coach) | Nom, classement, meilleur classement, âge (affiché s'il le décide), présentation, disponibilités | Adultes inscrits (sans l'âge sauf choix du professeur) et coach | Effacé avec le compte du professeur | Consentement du professeur |
| Pièces justificatives d'un professeur (carte professionnelle, diplôme, déclaration d'auto-entrepreneur) | Vérifier le droit d'enseigner avant de rendre le professeur visible | Professeurs | Fichiers PDF / photo, date de fin de validité de la carte | Le coach seulement (consultation inscrite au journal) et le professeur pour ses propres pièces | Effacées avec le compte du professeur | Obligation de vérification du club |
| Partenaire d'un cours à deux (donné par l'adulte) | Organiser un cours à deux | Partenaires d'adultes | Prénom, nom, âge, classement ou niveau | Le coach seulement | Effacé avec la demande ou le compte de l'adulte | Intérêt légitime (l'adulte prévient son partenaire) |
| Centre de compétition jeunes : fiche joueur | Suivre la progression des jeunes compétiteurs | Jeunes (mineurs) | Prénom, nom, naissance, classement, profil de jeu, santé (facultatif), notes du coach | Le coach ; la famille (sauf notes privées) | Saison en cours puis 12 mois après le départ | Accord des parents, mission du club |
| Objectifs, évaluations, bulletins, matchs | Bilan de début d'année, objectifs par trimestre, bulletins | Jeunes | Notes, commentaires, résultats | Le coach ; le jeune et sa famille (lecture seule) | Idem fiche | Idem |
| Matchs déclarés par le jeune | Réfléchir à ses matchs, informer le coach | Jeunes | Date, type de match, résultat, score, niveau de l'adversaire (jamais de nom), ressenti, 2 points forts et 1 point à améliorer, réponse du coach | Le jeune (écriture 7 jours) et le coach ; le compte relié au jeune (l’espace de l’enfant, ouvert avec l’e-mail du parent) | Idem fiche | Idem |
| Étoiles de fin de cours | Encourager l'effort, l'attitude et les progrès | Jeunes | Date du cours, 1 à 3 étoiles, raison positive, court mot du coach | Le coach (écriture) ; le jeune et sa famille (lecture) | Idem fiche | Idem |
| Auto-évaluation du jeune | Faire s'exprimer le jeune en fin de trimestre | Jeunes | Choix proposés, mot libre (300 caractères) | Le jeune, sa famille ; le coach une fois envoyée | Idem fiche | Idem |
| Vidéos et analyses | Analyser les gestes techniques | Jeunes, adultes | Vidéos, images annotées, commentaires, commentaire audio du coach (voix du coach, jamais celle de l’élève) | Le coach ; la personne concernée | 12 mois puis suppression automatique | Droit à l'image signé (jeunes), consentement (adultes) |
| Discussion liée à une analyse | Échanger sur une analyse | Jeunes, adultes | Messages | Le coach et la personne concernée | Avec la vidéo | Idem |
| Comptes de connexion des familles (un compte = l'e-mail du parent, qui ouvre l'espace de l'enfant ; accords donnés en ligne par le parent avec son mot de passe : date, nom du parent, mode « en ligne », retirables) | Accès sécurisé | Parents, jeunes | E-mail, mot de passe chiffré, dernière connexion | Le coach (liste d'accès) | Tant que la fiche existe | Accord des parents |
| Journal de sécurité | Détecter les usages anormaux | Tous les comptes | Qui, quelle action, quand (jamais le contenu) | Le coach / le propriétaire du site | 12 mois | Intérêt légitime (sécurité) |

**Destinataires / sous-traitants** : Vercel (hébergement), Neon (base de données). Aucun autre service, aucune publicité, aucune mesure d'audience, aucune transmission hors de l'Union européenne ⚠️ à confirmer avec les régions choisies.

**Mesures de sécurité** : mots de passe chiffrés (Argon2) ; double authentification du coach ; blocage après 5 erreurs ; session fermée après 30 minutes ; connexion chiffrée imposée ; cloisonnement strict (aucun accès des adultes aux jeunes, chaque famille voit son enfant) ; vidéos servies seulement après vérification des droits ; journal des actions sensibles ; suppression automatique des vidéos après 12 mois ; droits d'accès / effacement par la personne ou le coach. Détails : `apps/SECURITE.md`.

**Droits des personnes** : accès et copie (bouton « télécharger »), effacement (bouton « supprimer »), rectification (le coach), retrait du droit à l'image (les vidéos du jeune sont alors supprimées).

**Président et bureau du club** (22/10/2026) : comptes créés sur invitation du coach (e-mail, prénom, mot de passe chiffré ; lien à usage unique valable 7 jours). Le PRÉSIDENT gère le planning du club et voit les cours particuliers : demandes de cours des adultes (nom, âge, niveau, téléphone), activité et pièces justificatives des professeurs, comme le coach ; il peut confirmer / libérer un cours, arrêter une série et valider un professeur (ouverture d'une pièce inscrite au journal). Les MEMBRES DU BUREAU voient seulement le planning du club, en lecture seule. Ni l'un ni l'autre n'a accès aux jeunes du Centre de compétition jeunes, aux vidéos ni au tableau de bord (refus par défaut côté serveur). Accès retiré à tout moment par le coach ; double authentification possible (obligatoire pour le président si `REQUIRE_STAFF_2FA`). Test `apps/api/test/club-access.e2e-spec.ts`.

**Entraîneurs de comité** : comptes créés par le coach (e-mail, prénom, mot de passe chiffré). Chacun ne voit que les jeunes que le coach coche ; ni santé, ni notes privées ; aucun accès aux adultes. Ouvertures de fiche et de vidéo inscrites au journal (12 mois). Compte supprimable à tout moment par le coach ; double authentification possible.

**Programmations de tournoi** : document déposé par le coach ou un entraîneur de comité pour des jeunes précis (titre, fichier, jeunes concernés, auteur). Visible du coach et des entraîneurs concernés ; de la famille et du jeune seulement si le déposant l'a partagé. Conservation 12 mois, suppression avec la fiche.
- Renseignements saisis par les parents (club, licence, classement, main, revers, entraînement, disponibilités, santé facultative) : base légale = consentement des responsables légaux ; modifiables à tout moment ; visibles du coach et des entraîneurs (santé : coach et parents seulement) ; effacés avec la fiche.

## Planning du club (réservé au coach)
- Finalité : préparer le planning prévisionnel de l'année (tournois, animations, matchs par équipes, stages, bulle, réfection des terrains) et l'affiche du mois.
- Données : types d'événements, dates, terrains, équipes (catégories, jamais de noms d'enfants), et les NOMS de professeurs, bénévoles et membres du bureau affectés (adultes du club). Aucune donnée d'élève.
- Accès : coach seul. Les noms n'apparaissent sur l'affiche imprimée que si le coach coche « Montrer les professeurs ». Suppression possible à tout moment par le coach.

## Partenaires (sponsors) du club (coach et président)
- Finalité : suivre les entreprises qui soutiennent le club (contrat, contreparties), mettre leur logo sur les affiches et préparer un dossier de présentation.
- Données : nom de l'entreprise, personne à contacter (nom, téléphone, e-mail professionnels, facultatifs), montant, dates du contrat, logo, note. Aucune donnée d'élève.
- Accès : coach et président seulement (le bureau, les entraîneurs, les adultes et les familles n'y ont aucun accès). Le logo n'est envoyé nulle part ailleurs : il reste dans la base du club. Suppression possible à tout moment.

## Affiches de résultats enregistrées en ligne (coach, président, bureau)
- Finalité : préparer et reprendre sur n'importe quel appareil une affiche de résultats de tournois ou un bilan d'événement (texte, photos) pour le club et les réseaux sociaux ; l'enregistrement est automatique pendant le travail dans le studio d'affiche.
- Données : titre, noms des tournois, résultats (prénoms seulement pour les enfants), photos. Seulement des photos d'enfants dont les parents ont donné le droit à l'image.
- Accès : coach, président et bureau (jamais les entraîneurs, familles, jeunes, adultes). Aucun service extérieur. Suppression à la main (🗑️) ou automatique après 12 mois sans modification (tâche nocturne).

## Aide au tournoi d'une animation (coach, président, bureau)
- Finalité : organiser un tournoi amical pendant une animation du club (équipes, ordre des matchs pour limiter l'attente, scores, classement) ; le tournoi est rattaché à l'animation du planning, sur n'importe quel appareil.
- Données : réglages (simple / double, terrains, durée, format), PRÉNOMS des joueurs (jamais de nom de famille ni d'autre information sur un enfant), scores. Aucune photo.
- Accès : coach, président et bureau (jamais les entraîneurs, familles, jeunes, adultes). Aucun service extérieur. Le serveur reconstruit le contenu champ par champ (`sanitizeTournoi`). Suppression : avec l'animation, par « Recommencer à zéro », ou automatiquement après 12 mois sans modification (tâche nocturne).

**Effacements automatiques (27/10/2026)** : tâche nocturne : vidéos de plus de 12 mois, journal de plus de 12 mois, programmations de tournoi de plus de 12 mois, demandes de cours particuliers 12 mois après le cours, jetons de connexion périmés, invitations périmées ou utilisées depuis plus de 30 jours.

## Progression des séances des profs (11/11/2026)
Chaque prof (coach ou entraîneur) peut créer des groupes (nom, niveau, nombre de joueurs) avec un bilan de départ et 30 séances. Texte libre possible (« remarques », notes de séance) : l'écran demande de ne jamais écrire de nom d'élève. Visible de la seule personne qui l'a écrite (ni le coach pour un entraîneur, ni le président, le bureau, les familles). Supprimé avec le compte du prof et après 12 mois sans modification.

Mise à jour du 19/11/2026 : chaque groupe peut aussi avoir la liste des PRÉNOMS de ses joueurs (pas de nom de famille, 40 au plus, 30 caractères) et un appel par séance (présent, absent, excusé ; les 80 dernières séances). Données de mineurs pour la plupart : visibles du seul prof qui les a saisies (mêmes règles que ci-dessus : ni coach pour un entraîneur, ni président, bureau, familles), effacées avec le groupe, avec le compte du prof et 12 mois après la dernière modification. Finalité : faire l'appel et suivre la présence ; pas de partage.

Mise à jour du 23/12/2026 : chaque groupe peut aussi garder une liste d'ADRESSES E-MAIL de parents (60 au plus, sans nom d'enfant, saisies par le prof) pour le prévenir par e-mail (cours annulé, horaire, rappel). Le site ne fait que PRÉPARER le message (lien `mailto:`, copie) : aucun envoi par le site, aucun service extérieur ; les adresses passent en copie cachée. Visibles du seul prof qui les a saisies, effacées avec le groupe, le compte du prof et 12 mois après la dernière modification. Finalité : informer les familles du déroulement des cours.

## Match en direct (statistiques)
- Données : points d'un match saisis par le coach, un entraîneur ou un parent (prénom facultatif de l'enfant, classements, résultat de chaque point). Jamais de nom d'adversaire.
- Conservation : uniquement dans le navigateur de l'appareil (aucun envoi, aucun serveur) ; effaçable match par match ou en vidant les données du navigateur.

## Présences d'un stage (coach seul)
- Données : liste des inscrits importée du fichier de la plateforme d'inscription (prénom, nom, âge, niveau, téléphone, prix, créneau), présences, paiements, remarques du coach. Enfants et adultes.
- Finalité : faire l'appel d'un stage et imprimer les feuilles de présence, depuis le téléphone ou l'ordinateur du coach.
- Conservation : gardées sur le serveur (table `ClubSetting`, clé `stage`) ET dans le navigateur du coach ; effacées automatiquement 12 mois après la dernière modification, ou par « Tout effacer ».
- Accès : coach seul (403 pour tous les autres rôles, test `stage.e2e-spec.ts`). Avant ce changement (21/12/2026) ces données ne quittaient jamais l'appareil ; décidé avec le coach le 22/12/2026.

## Inscriptions des adhérents (formulaire public)
- Finalité : inscrire les adhérents (adultes et enfants) aux formules du club, calculer le tarif avec la réduction famille et placer chacun dans un cours.
- Données : contact (prénom, nom, e-mail, téléphone, adresse) ; pour chaque personne : prénom, nom, date de naissance, classe ou situation (scolarité, étudiant, adulte), sexe, nouvel adhérent ou non, n° de licence et classement facultatifs, formule et créneaux choisis, réponses aux questions ajoutées par le coach, engagement de fournir un certificat médical (le certificat lui-même n'est PAS envoyé), mode de règlement souhaité, accord pour les photos.
- Personnes concernées : adultes et enfants (le formulaire est rempli par un adulte ou le parent). Aucun paiement en ligne.
- Accès : le formulaire est public (limité à 6 envois par minute et par adresse) ; la lecture est réservée au COACH seul (403 pour tous les autres rôles, test `inscriptions.e2e-spec.ts`). Le prix est recalculé par le serveur.
- Conservation : table `Registration`, effacée automatiquement 18 mois après l'envoi, ou à la main par le coach (bouton « Supprimer »).
- Exports : fichiers Excel et listes imprimées fabriqués dans le navigateur du coach, rien n'est envoyé ailleurs. Décidé avec le coach le 22/12/2026.

## Formulaires libres (stages, animations…)
- Finalité : inscrire des personnes à un stage, une animation ou un autre événement du club avec un formulaire créé par le coach (questions, formules et prix choisis par lui).
- Données : contact (prénom, nom, e-mail, téléphone, adresse si le coach la demande) ; pour chaque inscrit : prénom, nom, date de naissance si demandée, formule et créneaux, réponses aux questions du coach (le coach choisit ce qu'il demande : éviter les données de santé détaillées), mode de règlement souhaité, accord pour les photos. Adultes et enfants (rempli par un adulte ou le parent). Aucun paiement en ligne.
- Accès : formulaire public (6 envois par minute et par adresse) ; lecture, réglage et suppression réservés au COACH seul (403 pour tous les autres rôles, test `forms.e2e-spec.ts`). Prix recalculé par le serveur.
- Conservation : tables `CustomForm` et `FormResponse` ; les réponses sont effacées 18 mois après l'envoi, ou avec le formulaire quand le coach le supprime.
- Exports : fichiers Excel et feuilles de présence fabriqués dans le navigateur du coach. Décidé avec le coach le 22/12/2026.

## Réservation des terrains (adultes autorisés)
- Finalité : permettre aux adhérents adultes que le coach autorise de réserver un terrain (créneaux d'1 h, 4 jours à l'avance, une réservation à la fois, avec un partenaire) en voyant les terrains déjà pris.
- Données : date, heure, terrain, compte de la personne qui réserve, partenaire (autre adhérent autorisé, ou joueur extérieur : prénom seulement), indication « 10 € payés » cochée par le coach pour un extérieur. Aucun paiement en ligne. Jamais de donnée d'enfant.
- Accès : le coach autorise chaque compte adulte (`courtAccess`) ; les adultes autorisés voient les noms sur la grille ; coach, président, bureau et entraîneurs voient la grille ; le coach et le président annulent. Test `courts.e2e-spec.ts`.
- Conservation : table `CourtBooking` ; effacée avec le compte, quand l'accès est retiré (réservations à venir) et automatiquement 12 mois après la date. Décidé avec le coach le 29/12/2026.

## Fiche annuelle du joueur (Centre de compétition)
- Finalité : document individuel imprimable (objectifs, bilan des trimestres, compétition) pour le suivi d'un jeune du Centre.
- Données : textes écrits par le coach ou l'entraîneur (synthèse, priorités, objectifs) + données déjà présentes dans la fiche (évaluations, objectifs, matchs). Jamais la santé ni les notes privées.
- Accès : le coach et les entraîneurs de CE joueur seulement (403 pour familles, adultes, jeunes). Test `fiche.e2e-spec.ts`.
- Conservation : table `ClubSetting` (clé `fiche:<joueur>:<saison>`) ; effacée avec la fiche du joueur. Décidé avec le coach le 29/12/2026.

## Disponibilités des joueurs pour les matchs par équipes
- Finalité : permettre au capitaine (le coach) de savoir qui est disponible pour chaque rencontre d'une équipe d'adultes (ex. +35 ans messieurs), sans recopier des messages.
- Données : le PRÉNOM que le joueur écrit lui-même et sa réponse (dispo, pas dispo, peut-être) pour chaque rencontre, avec l'heure de la dernière réponse. Jamais de nom de famille, de téléphone ni d'e-mail. La page est publique (lien reçu sur WhatsApp), sans compte ; un joueur ne voit jamais les réponses des autres.
- Accès : lecture et suppression par le COACH seul (403 pour président, bureau, entraîneurs, adultes, familles). Envoi public limité à 20 par minute et par adresse, 60 joueurs au plus par équipe. Test `dispo.e2e-spec.ts`.
- Conservation : table `ClubSetting` (clé `dispo:<sondage>:<prénom>`) ; effacée par le coach à tout moment et automatiquement 12 mois après la dernière modification. Le fichier de suivi (.csv) est fabriqué dans le navigateur du coach. Décidé avec le coach le 1/1/2027.
