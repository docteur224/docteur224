/**
 * L'état d'un rendez-vous, écrit une seule fois.
 *
 * Jusqu'ici chaque écran redéfinissait sa propre table de libellés et de
 * teintes : l'agenda, le détail, la fiche patient, le centre d'appel. Quatre
 * tables pour quatre endroits, qui divergeaient — « En attente » ici,
 * « En attente de confirmation » là — et dont aucune ne connaissait la
 * valeur `absent` ajoutée par la migration 0063.
 *
 * Onze états affichables, dont un seul n'existe pas en base :
 *
 *   à qualifier — un rendez-vous dont l'heure est passée et que personne n'a
 *   tranché. Ce n'est pas un statut stocké, et il ne doit pas l'être : il se
 *   DÉDUIT de la date et de l'état. L'écrire en base supposerait un travail
 *   de fond qui repasserait sur chaque ligne à minuit, et qui se tromperait
 *   dès qu'il ne tournerait pas.
 *
 *   Nuance : une DEMANDE restée en attente dont l'heure est passée est « à
 *   qualifier » pendant 72 h — le praticien peut encore trancher — puis la
 *   plateforme la CLÔT en `expiree` (migration 0101), statut bien réel et
 *   stocké. L'affichage n'en dépend pas pour autant : avant la bascule, la
 *   déduction « à qualifier » fait déjà le bon rendu ; `expiree` n'ajoute que
 *   la clôture et la notification du patient, pas une vérité d'affichage.
 *
 * Pur TypeScript : ni React, ni Supabase. Utilisable des deux côtés.
 */

/**
 * Les dix valeurs de l'enum `statut_rdv` en base. Les trois dernières viennent
 * de la salle d'attente (migration 0111) : elles ne concernent que le jour J.
 */
export type StatutRdv =
  | "en_attente"
  | "confirme"
  | "present"
  | "annule"
  | "honore"
  | "absent"
  | "expiree"
  | "appele"
  | "en_consultation"
  | "parti";

/** Ce que l'écran montre : les statuts de la base, plus l'état déduit. */
export type StatutAffiche = StatutRdv | "a_qualifier";

interface Apparence {
  libelle: string;
  /** Classes Tailwind du badge (fond + texte), tokens de la charte. */
  classe: string;
}

/*
 * Le libellé porte l'information à lui seul : la couleur n'est qu'un renfort.
 * Un daltonien, une impression en noir et blanc ou un écran au soleil ne
 * doivent rien enlever à la lecture.
 */
export const APPARENCE_STATUT: Record<StatutAffiche, Apparence> = {
  honore: { libelle: "Honoré", classe: "bg-green-soft text-green" },
  absent: { libelle: "Non honoré", classe: "bg-red-soft text-red" },
  annule: { libelle: "Annulé", classe: "bg-bg text-muted" },
  present: { libelle: "Présent", classe: "bg-teal-soft text-teal" },
  confirme: { libelle: "Confirmé", classe: "bg-teal-soft text-blue" },
  en_attente: { libelle: "En attente", classe: "bg-amber-soft text-amber" },
  a_qualifier: { libelle: "À qualifier", classe: "bg-orange-soft text-orange" },
  // Neutre : la demande n'a pas été traitée à temps. Ni reproche au patient
  // (ce n'est pas « Non honoré »), ni décision du cabinet (ce n'est pas
  // « Annulé ») — le gris dit « sans suite » sans juger personne.
  expiree: { libelle: "Expirée", classe: "bg-bg text-muted" },
  appele: { libelle: "Appelé", classe: "bg-teal-soft text-teal" },
  en_consultation: { libelle: "En consultation", classe: "bg-teal-soft text-blue" },
  // Venu, puis reparti sans consulter : à ne pas confondre avec « Non honoré ».
  parti: { libelle: "Parti", classe: "bg-bg text-muted" },
};

export const libelleStatut = (s: StatutAffiche): string =>
  APPARENCE_STATUT[s]?.libelle ?? "Statut inconnu";
export const classeStatut = (s: StatutAffiche): string =>
  APPARENCE_STATUT[s]?.classe ?? "bg-bg text-muted";

/**
 * Le rendez-vous a-t-il eu lieu ? Comparaison sur la date ET l'heure : à
 * 09 h 00, le rendez-vous de 14 h du même jour n'est pas passé.
 *
 * `maintenant` est injectable pour que les tests n'attendent pas demain.
 */
export function rdvPasse(date: string, heure: string, maintenant = new Date()): boolean {
  const p = (n: number) => `${n}`.padStart(2, "0");
  const horodatage =
    `${maintenant.getFullYear()}-${p(maintenant.getMonth() + 1)}-${p(maintenant.getDate())}` +
    ` ${p(maintenant.getHours())}:${p(maintenant.getMinutes())}`;
  return `${date} ${heure.slice(0, 5)}` <= horodatage;
}

/**
 * L'état à afficher, règle métier comprise.
 *
 * Un rendez-vous passé qui est resté « en attente » ou « confirmé » n'est ni
 * l'un ni l'autre : il attend d'être qualifié. Annulé, honoré et absent sont
 * des faits acquis — la date n'y change rien.
 */
export function statutAffiche(
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): StatutAffiche {
  const s = rdv.statut as StatutRdv;
  // « Présent » est un fait d'accueil, au même titre qu'annulé, honoré ou
  // absent : la date ne le transforme pas en « à qualifier ». `expiree` est
  // lui aussi un fait acquis — la clôture d'une demande sans suite (0101).
  // Seuls ces deux états attendent encore quelque chose. Tous les autres sont
  // des faits, ceux de la salle d'attente compris.
  if (s !== "en_attente" && s !== "confirme") return s;
  return rdvPasse(rdv.date, rdv.heure, maintenant) ? "a_qualifier" : s;
}

/** Un rendez-vous à venir, encore en attente, peut être confirmé. */
export const estConfirmable = (
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): boolean => statutAffiche(rdv, maintenant) === "en_attente";

/** Un rendez-vous passé non tranché attend « honoré » ou « absent ». */
export const estAQualifier = (
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): boolean => statutAffiche(rdv, maintenant) === "a_qualifier";

/*
 * Les transitions de présence, écrites une seule fois et partagées avec la
 * base (fonction `qualifier_rdv`, migration 0075). L'interface s'en sert pour
 * décider quelles actions montrer ; la base, elle, reste seule juge — ces
 * aides ne font que choisir ce qu'on propose, jamais ce qu'on autorise.
 *
 *   en attente / confirmé → présent → honoré / absent
 *                         → honoré / absent
 *   (annulé est un fait à part, hors de ce cycle)
 */

/** La date du jour au format ISO, lue sur l'horloge locale. */
const aujourdhuiISO = (maintenant: Date): string => {
  const p = (n: number) => `${n}`.padStart(2, "0");
  return `${maintenant.getFullYear()}-${p(maintenant.getMonth() + 1)}-${p(maintenant.getDate())}`;
};

/**
 * Peut-on marquer ce patient « présent » ?
 *
 * Tant que rien n'est tranché, ET pas avant le jour du rendez-vous : « présent »
 * constate une arrivée à l'accueil, ce qui ne se devine pas trois jours à
 * l'avance. L'écran proposait le bouton sur un rendez-vous de la semaine
 * suivante, et la base l'acceptait — le patient figurait alors comme présent
 * à un rendez-vous qui n'avait pas eu lieu.
 *
 * Un rendez-vous passé resté sans décision (« à qualifier ») garde le droit :
 * c'est le rattrapage normal, présent puis honoré, après coup.
 */
export const estMarquablePresent = (
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): boolean => {
  const e = statutAffiche(rdv, maintenant);
  if (e !== "en_attente" && e !== "confirme" && e !== "a_qualifier") return false;
  return rdv.date <= aujourdhuiISO(maintenant);
};

/** Depuis « présent », le seul pas qui reste normal est « honoré ». */
export const estHonorableDepuisPresent = (rdv: { statut: string }): boolean =>
  rdv.statut === "present";

/* ===== Point de vue du patient : « À venir » / « Passés » ===== */

/**
 * Un rendez-vous est « à venir » pour le patient tant qu'il est encore
 * attendu : en attente de confirmation, ou confirmé, ET pas encore commencé.
 *
 * Tout le reste — honoré, non honoré, présent (le patient est déjà arrivé),
 * annulé, ou simplement passé sans avoir été tranché — appartient à
 * l'historique (« Passés »). `statutAffiche` fait déjà le travail : un
 * rendez-vous en attente ou confirmé dont l'heure est passée devient
 * « à qualifier », qui n'est donc pas « à venir ».
 *
 * C'est la même frontière que les verrous de la base (migration 0094) : un
 * rendez-vous « à venir » est exactement celui que le patient peut encore
 * annuler ou déplacer.
 */
export const estRdvAVenir = (
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): boolean => {
  const e = statutAffiche(rdv, maintenant);
  return e === "en_attente" || e === "confirme";
};

/**
 * Délai de prévenance patient : en-deçà, un rendez-vous ne s'annule ni ne se
 * déplace plus en ligne. Le patient doit joindre le cabinet, qui peut encore
 * libérer le créneau pour un autre. Même valeur que le garde de la base.
 */
export const PREVENANCE_PATIENT_MINUTES = 60;

/**
 * Le patient peut-il encore annuler ou déplacer lui-même ce rendez-vous ?
 *
 * À venir, ET à plus d'une heure du début. Sous cette heure, il reste
 * « à venir » (donc visible dans l'onglet et avec ses boutons), mais toute
 * tentative renvoie vers le cabinet : c'est la même frontière que le garde
 * serveur (migration 0099), reproduite ici pour l'expliquer avant d'agir.
 *
 * Le début est reconstruit en heure LOCALE à partir de la date et de l'heure,
 * comme `rdvPasse` : on compare deux horloges murales, sans fuseau.
 */
export const patientPeutGerer = (
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): boolean => {
  if (!estRdvAVenir(rdv, maintenant)) return false;
  const [y, mo, d] = rdv.date.split("-").map(Number);
  const [h, mi] = rdv.heure.slice(0, 5).split(":").map(Number);
  const debut = new Date(y, (mo ?? 1) - 1, d, h ?? 0, mi ?? 0).getTime();
  return debut - maintenant.getTime() >= PREVENANCE_PATIENT_MINUTES * 60_000;
};

/*
 * Le même statut, dit au patient. Un rendez-vous passé que le praticien n'a
 * pas encore tranché est « à qualifier » pour lui ; pour le patient, cette
 * qualification ne le regarde pas — il voit simplement « Passé », en neutre.
 * Le reste des libellés et des teintes vient de la source unique.
 */
export const libelleStatutPatient = (
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): string => {
  const e = statutAffiche(rdv, maintenant);
  if (e === "a_qualifier") return "Passé";
  // Dit au patient ce que c'est, de son point de vue : sa DEMANDE a expiré,
  // pas « son rendez-vous » — il n'en a jamais eu de confirmé.
  if (e === "expiree") return "Demande expirée";
  // Reparti avant d'être reçu : le cabinet le note, le patient n'a pas à se le
  // voir reprocher.
  if (e === "parti") return "Passé";
  return libelleStatut(e);
};

export const classeStatutPatient = (
  rdv: { date: string; heure: string; statut: string },
  maintenant = new Date()
): string => {
  const e = statutAffiche(rdv, maintenant);
  return e === "a_qualifier" ? "bg-bg text-muted" : classeStatut(e);
};

/** Un statut de présence déjà posé peut être repris pour corriger une erreur. */
export const estCorrigeable = (rdv: { statut: string }): boolean =>
  ["present", "honore", "absent", "appele", "en_consultation", "parti"].includes(rdv.statut);

/**
 * Le créneau vient d'être pris par quelqu'un d'autre : même heure (23505), ou
 * heure qui chevauche (23P01, contrainte `rdv_sans_chevauchement`, 0113).
 */
export const estCreneauPris = (erreur: { code?: string } | null | undefined): boolean =>
  erreur?.code === "23505" || erreur?.code === "23P01";

/**
 * Les motifs d'annulation proposés, selon QUI annule.
 *
 * La liste existait en double — dans l'agenda du praticien et dans le centre
 * d'appel — avec une divergence volontaire : le praticien dit « je suis
 * indisponible », l'administration « le praticien est indisponible ». Les
 * fusionner en une seule liste aurait fait dire au secrétariat une phrase qui
 * n'est pas la sienne ; on paramètre donc le point de vue plutôt que de
 * recopier la liste une troisième fois.
 *
 * `parLePraticien` : vrai quand c'est le médecin lui-même qui annule, faux
 * pour son secrétariat ou l'administration.
 */
export const motifsAnnulationRdv = (parLePraticien: boolean): string[] => [
  "Le patient s’est décommandé",
  "Le patient ne s’est pas présenté",
  "Le patient ne peut plus se déplacer",
  parLePraticien ? "Je suis indisponible ce jour-là" : "Le praticien est indisponible",
  "Rendez-vous en double",
  "Erreur de saisie",
];
