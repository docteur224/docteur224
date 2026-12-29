/** Utilitaires de dates en français pour les écrans de réservation. */

export const JOURS_LONGS = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
];

export const JOURS_COURTS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

/** Abréviations affichées dans les pastilles de date des cartes RDV (« 11 JUIN »). */
export const MOIS_ABREGES = [
  "JANV",
  "FÉVR",
  "MARS",
  "AVR",
  "MAI",
  "JUIN",
  "JUIL",
  "AOÛT",
  "SEPT",
  "OCT",
  "NOV",
  "DÉC",
];

/**
 * Mois abrégés à 3 lettres, minuscules, pour les dates courtes
 * (« 21 déc. 2026 », « Jeu 30 jui. »). Règle tenue partout : toujours
 * 3 lettres — ni « déce. », ni « janv. ». Juin et juillet partagent « jui. »,
 * seul cas où 3 lettres ne départagent pas.
 */
export const MOIS_COURTS = [
  "jan",
  "fév",
  "mar",
  "avr",
  "mai",
  "jui",
  "jui",
  "aoû",
  "sep",
  "oct",
  "nov",
  "déc",
];

export const MOIS_LONGS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** Date locale → « AAAA-MM-JJ ». */
export function versISO(d: Date): string {
  const mois = `${d.getMonth() + 1}`.padStart(2, "0");
  const jour = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${mois}-${jour}`;
}

/** « AAAA-MM-JJ » → Date locale (sans décalage de fuseau). */
export function depuisISO(iso: string): Date {
  const [annee, mois, jour] = iso.split("-").map(Number);
  return new Date(annee, mois - 1, jour);
}

/** « 2026-06-11 » → « jeudi 11 juin 2026 ». */
export function formatDateLongue(iso: string): string {
  const d = depuisISO(iso);
  return `${JOURS_LONGS[d.getDay()]} ${d.getDate()} ${MOIS_LONGS[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Libellé compact d'une date pour les cartes de résultats :
 * « Aujourd'hui », « Demain », sinon « Jeu 30 jui. ».
 */
export function formatDateRelative(iso: string, maintenant = new Date()): string {
  const aujourdhui = versISO(maintenant);
  if (iso === aujourdhui) return "Aujourd’hui";
  const demain = new Date(maintenant);
  demain.setDate(demain.getDate() + 1);
  if (iso === versISO(demain)) return "Demain";
  const d = depuisISO(iso);
  return `${JOURS_COURTS[d.getDay()]} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}.`;
}

export function capitaliser(texte: string): string {
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

/** Disponibilité telle qu'affichée sur une carte de résultats. */
export interface DispoAffichee {
  /** Pilote la couleur de la pastille (vert pour aujourd'hui). */
  type: "aujourdhui" | "bientot" | "aucune";
  /** « Dispo aujourd'hui », « Demain », « Jeudi », « 12 déc. » ou « Sur demande ». */
  label: string;
  /** Première heure réservable du jour annoncé, "" s'il n'y en a aucune. */
  premiereHeure: string;
}

/**
 * Badge de disponibilité d'une carte de résultats, DÉRIVÉ de la prochaine
 * disponibilité réelle (`prochaineDisponibilite`). Badge et heure sortent ainsi
 * de la MÊME source : ils ne peuvent plus se contredire — le cas « Dispo
 * aujourd'hui » collé à une heure de demain venait de deux calculs séparés
 * (badge déduit du seul jour d'ouverture, heure déduite de la vraie dispo), qui
 * divergeaient dès que la journée était ouverte mais ses créneaux tous passés.
 *
 * Libellé : aujourd'hui / demain / nom du jour dans la semaine, puis une date
 * courte (« 12 déc. ») au-delà.
 */
export function dispoAffichee(
  dispo: { dateISO: string; heures: string[] } | null,
  maintenant = new Date()
): DispoAffichee {
  if (!dispo || dispo.heures.length === 0) {
    return { type: "aucune", label: "Sur demande", premiereHeure: "" };
  }
  const premiereHeure = dispo.heures[0];
  if (dispo.dateISO === versISO(maintenant)) {
    return { type: "aujourdhui", label: "Dispo aujourd'hui", premiereHeure };
  }
  const dans = joursJusqua(dispo.dateISO, maintenant);
  const d = depuisISO(dispo.dateISO);
  const label =
    dans === 1
      ? "Demain"
      : dans <= 6
        ? capitaliser(JOURS_LONGS[d.getDay()])
        : `${d.getDate()} ${MOIS_COURTS[d.getMonth()]}.`;
  return { type: "bientot", label, premiereHeure };
}

/**
 * Comme `toLocaleDateString('fr-FR', options)`, mais le mois abrégé tient
 * TOUJOURS sur 3 lettres (MOIS_COURTS : « jan. », « déc. »…) au lieu des
 * abréviations du locale, de longueur variable (« janv. », « févr. »,
 * « juil. », « sept. » à 4 lettres, « mars » et « juin » non abrégés).
 *
 * On ne touche qu'à la partie « mois » : jour, année, heure, fuseau et
 * séparateurs restent exactement ceux du locale. À n'utiliser qu'avec
 * `month: 'short'`.
 */
export function formatDateIntl(
  valeur: string | number | Date,
  options: Intl.DateTimeFormatOptions
): string {
  const d = valeur instanceof Date ? valeur : new Date(valeur);
  return new Intl.DateTimeFormat("fr-FR", options)
    .formatToParts(d)
    .map((p) => {
      if (p.type !== "month") return p.value;
      // Indice du mois dans le MÊME fuseau que le formatage demandé.
      const n = Number(
        new Intl.DateTimeFormat("fr-FR", { month: "numeric", timeZone: options.timeZone }).format(d)
      );
      return `${MOIS_COURTS[n - 1]}.`;
    })
    .join("");
}

/** « Aujourd’hui », « Hier », « Il y a 3 mois »… pour un jour passé « AAAA-MM-JJ ». */
export function ilYaJours(iso: string, maintenant = new Date()): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  const jours = Math.floor((maintenant.getTime() - d.getTime()) / 86_400_000);
  if (jours <= 0) return "Aujourd’hui";
  if (jours === 1) return "Hier";
  if (jours < 7) return `Il y a ${jours} jours`;
  if (jours < 30) {
    const s = Math.floor(jours / 7);
    return `Il y a ${s} semaine${s > 1 ? "s" : ""}`;
  }
  if (jours < 365) return `Il y a ${Math.floor(jours / 30)} mois`;
  const a = Math.floor(jours / 365);
  return `Il y a ${a} an${a > 1 ? "s" : ""}`;
}

/**
 * Maintenant, à l'heure de Conakry (UTC+0 toute l'année), quel que soit le
 * fuseau de l'appareil : les heures de rendez-vous sont celles de Guinée. Une
 * date dont les lecteurs LOCAUX rendent l'heure guinéenne, à passer aux
 * fonctions qui acceptent `maintenant`.
 */
export function maintenantConakry(): Date {
  const d = new Date();
  return new Date(d.getTime() + d.getTimezoneOffset() * 60_000);
}

/** « 2024-03-12 » → « 12/03/2024 ». */
export function formatDateCourte(iso: string): string {
  const [annee, mois, jour] = iso.split("-");
  return `${jour}/${mois}/${annee}`;
}

/** Âge en années révolues à partir d'une date de naissance « AAAA-MM-JJ ». */
export function calculerAge(dateNaissanceISO: string): number {
  const naissance = depuisISO(dateNaissanceISO);
  const aujourdhui = new Date();
  let age = aujourdhui.getFullYear() - naissance.getFullYear();
  const m = aujourdhui.getMonth() - naissance.getMonth();
  if (m < 0 || (m === 0 && aujourdhui.getDate() < naissance.getDate())) age--;
  return age;
}

export interface JourDispo {
  iso: string;
  /** « Auj. » pour aujourd'hui, sinon « Jeu », « Ven »… */
  labelJour: string;
  numero: number;
  mois: string;
  /** true si le médecin est fermé ce jour-là (pastille grisée, non cliquable) */
  ferme: boolean;
}

/**
 * Horizon de réservation : un an à partir d'aujourd'hui. Les disponibilités
 * ne sont pas chargées d'un bloc sur toute cette période — useDisponibilites
 * élargit sa fenêtre à la demande quand le patient navigue plus loin.
 */
export const HORIZON_RESERVATION_JOURS = 365;

/**
 * Date limite (incluse) de la fenêtre de réservation d'un médecin : aujourd'hui
 * + N mois, calculée sur le CALENDRIER (les mois n'ont pas tous 30 jours). Un
 * créneau au-delà n'est pas proposé au patient, sauf ouverture manuelle.
 */
export function dateLimiteReservation(horizonMois: number, maintenant = new Date()): string {
  const d = new Date(maintenant);
  d.setMonth(d.getMonth() + horizonMois);
  return versISO(d);
}

/** Nombre de jours calendaires entre aujourd'hui et une date ISO (jamais négatif). */
export function joursJusqua(dateISO: string, maintenant = new Date()): number {
  const base = depuisISO(versISO(maintenant)).getTime();
  return Math.max(0, Math.round((depuisISO(dateISO).getTime() - base) / 86400000));
}

/**
 * Délai de prévenance : on ne peut pas réserver un créneau qui commence dans
 * moins de 2 heures. Laisse une marge de préparation au médecin tout en
 * gardant le rendez-vous le jour même possible (à 13h, 15:00 reste ouvert).
 */
export const DELAI_PREVENANCE_HEURES = 2;

/**
 * Un créneau est-il encore réservable ? Faux pour le passé et pour tout ce
 * qui commence avant le délai de prévenance.
 *
 * Utilisé à la fois pour masquer les créneaux côté patient et pour refuser
 * une réservation forcée par l'URL — l'affichage ne suffit pas à protéger.
 *
 * Fuseau : la comparaison se fait en heure locale du runtime. La Guinée est à
 * UTC+0 toute l'année (pas d'heure d'été), donc le rendu serveur — en UTC sur
 * Vercel — donne le même résultat qu'un navigateur à Conakry. Un patient
 * connecté depuis un autre fuseau verra la grille filtrée selon son heure
 * locale, mais la revalidation serveur, elle, reste alignée sur Conakry.
 */
export function creneauReservable(dateISO: string, heure: string, maintenant = new Date()): boolean {
  const [h, min] = heure.split(":").map(Number);
  const debut = depuisISO(dateISO);
  debut.setHours(h, min, 0, 0);
  const limite = new Date(maintenant.getTime() + DELAI_PREVENANCE_HEURES * 3600000);
  return debut >= limite;
}

/**
 * Un créneau est-il déjà passé ? Vrai dès que son heure de début est derrière
 * nous — sans le délai de prévenance de `creneauReservable`.
 *
 * La distinction compte : le patient ne doit pas voir un créneau qui commence
 * dans une heure (prévenance), alors que le praticien garde la main sur sa
 * journée en cours jusqu'à la dernière minute. Seul le vrai passé est
 * verrouillé — on ne réécrit pas un agenda derrière soi.
 */
export function creneauPasse(dateISO: string, heure: string, maintenant = new Date()): boolean {
  const [h, min] = heure.split(":").map(Number);
  const debut = depuisISO(dateISO);
  debut.setHours(h, min, 0, 0);
  return debut < maintenant;
}

/** La journée est-elle antérieure à aujourd'hui ? (dates comparées, pas les heures) */
export function jourPasse(dateISO: string, maintenant = new Date()): boolean {
  return dateISO < versISO(maintenant);
}

/**
 * Bandeau de dates du panneau de réservation : `nb` jours consécutifs à
 * partir d'aujourd'hui + `decalage` jours. La semaine entière est proposée,
 * week-end compris : c'est le médecin qui décide de ses jours d'ouverture, et
 * les jours où il est fermé sont simplement grisés via `joursFermes`.
 *
 * Aucun jour n'est masqué a priori. Un filtre en dur sur le dimanche rendait
 * invisibles — et irréservables — les créneaux que le praticien avait ouverts
 * ce jour-là, alors que sa propre grille les affichait bien.
 *
 * `decalage` permet la navigation « page suivante / précédente » du bandeau :
 * il compte en jours calendaires, donc un décalage de `nb` fait défiler
 * exactement d'une page. La liste s'arrête à HORIZON_RESERVATION_JOURS, ce qui
 * borne naturellement le défilement avant.
 */
export function prochainsJours(
  joursFermes: number[],
  nb = 5,
  decalage = 0,
  horizonJours = HORIZON_RESERVATION_JOURS
): JourDispo[] {
  const resultat: JourDispo[] = [];
  const curseur = new Date();
  const aujourdhuiISO = versISO(curseur);
  const limite = new Date();
  limite.setDate(limite.getDate() + horizonJours);
  let ignores = 0;

  while (resultat.length < nb && curseur <= limite) {
    if (ignores < decalage) {
      ignores++;
    } else {
      const iso = versISO(curseur);
      resultat.push({
        iso,
        labelJour: iso === aujourdhuiISO ? "Auj." : JOURS_COURTS[curseur.getDay()],
        numero: curseur.getDate(),
        mois: MOIS_LONGS[curseur.getMonth()],
        ferme: joursFermes.includes(curseur.getDay()),
      });
    }
    curseur.setDate(curseur.getDate() + 1);
  }
  return resultat;
}

/**
 * Nombre total de jours affichables dans l'horizon donné.
 *
 * Tous les jours de la semaine sont affichables — y compris le week-end, que
 * le médecin est libre d'ouvrir — donc c'est simplement l'horizon,
 * aujourd'hui inclus.
 */
export function nbJoursAffichables(horizonJours = HORIZON_RESERVATION_JOURS): number {
  return horizonJours + 1; // aujourd'hui inclus
}

/** Un mois proposé dans le sélecteur « aller à » du bandeau de dates. */
export interface MoisDispo {
  /** Libellé affiché : « août 2026 ». */
  label: string;
  /** Décalage en jours affichables pour atteindre le 1er jour affichable du mois. */
  decalage: number;
}

/**
 * Mois couverts par l'horizon de réservation, avec le décalage à appliquer au
 * bandeau pour sauter directement au début de chacun. Permet d'atteindre le
 * 12e mois sans enchaîner les clics sur « › ».
 *
 * Le mois courant pointe sur aujourd'hui (décalage 0), pas sur le 1er du mois,
 * puisque les dates passées ne sont pas réservables.
 */
export function moisDeLHorizon(horizonJours = HORIZON_RESERVATION_JOURS): MoisDispo[] {
  const resultat: MoisDispo[] = [];
  const curseur = new Date();
  const limite = new Date();
  limite.setDate(limite.getDate() + horizonJours);
  let affichables = 0;
  let dernierMois = -1;

  while (curseur <= limite) {
    const mois = curseur.getMonth();
    if (mois !== dernierMois) {
      dernierMois = mois;
      resultat.push({
        label: `${MOIS_LONGS[mois]} ${curseur.getFullYear()}`,
        decalage: affichables,
      });
    }
    affichables++;
    curseur.setDate(curseur.getDate() + 1);
  }
  return resultat;
}

/**
 * Jours à charger pour couvrir un décalage donné du bandeau. Les jours
 * affichables sont désormais les jours calendaires — aucun n'est sauté — donc
 * la conversion se réduit au décalage lui-même, plus une marge d'un mois pour
 * ne pas relancer une requête à chaque clic sur « › ».
 *
 * Le plafond à HORIZON_RESERVATION_JOURS reste sûr : aucune date au-delà de
 * l'horizon n'est affichable, donc la fenêtre couvre toujours le bandeau.
 */
export function joursACharger(
  decalage: number,
  taillePage: number,
  horizonJours = HORIZON_RESERVATION_JOURS
): number {
  return Math.min(horizonJours, decalage + taillePage + 30);
}
