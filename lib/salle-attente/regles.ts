/*
 * Salle d'attente : ce que l'écran calcule. Ordre de la file, attente, retard,
 * listes du jour. Pur TypeScript, testé par scripts/tests/salle-attente.test.mjs.
 *
 * Les gestes, eux, sont décidés par la base (migration 0114). Les heures sont en
 * UTC, qui est l'heure de Conakry toute l'année : jamais celle de l'appareil.
 */

export type StatutSalle =
  | "en_attente" | "confirme" | "present" | "appele" | "en_consultation" | "honore" | "absent" | "annule" | "parti";

export interface PatientSalle {
  id: string;
  medecin_id: string;
  date: string;
  /** « HH:MM ». Pour un patient sans rendez-vous, son heure d'arrivée. */
  heure: string;
  statut: StatutSalle;
  ticket: string | null;
  arrive_a: string | null;
  appele_a: string | null;
  entre_a: string | null;
  termine_a: string | null;
  nb_appels: number;
  renvoye_fin_a: string | null;
  position_manuelle: number | null;
  heure_initiale: string | null;
  /** Médecin d'avant le premier transfert. */
  medecin_origine_id?: string | null;
  occupe_creneau: boolean;
  sans_rendez_vous: boolean;
  version: number;
  prenom: string;
  nom: string;
  motif: string | null;
  /** Deux statuts finaux, l'un donné pendant une coupure : l'assistante tranche. */
  conflit?: { actuel: StatutSalle; propose: StatutSalle } | null;
  /** Comment le prévenir : par son compte, par SMS, par SMS s'il est d'accord, ou pas du tout. */
  contact?: "compte" | "sms" | "accord" | "aucun";
  /** Le dernier message qui lui est destiné. */
  message?: { type: "transfere" | "deplace" | "annule" | "absent"; etat: "programme" | "envoye"; a: string; sms: EtatSms | null } | null;
}

export type EtatSms = "a_envoyer" | "en_cours" | "envoye" | "simule" | "ignore" | "echec";

/** Parti vers un autre jour : il n'est plus dans la liste d'aujourd'hui. */
export interface PatientReporte {
  id: string;
  medecin_id: string;
  prenom: string;
  nom: string;
  heure: string;
  vers_date: string;
  vers_heure: string;
}

export type OrdreFile = "rdv" | "arrivee";

export interface MedecinSalle {
  id: string;
  nom: string;
  salle_id: string;
  cabinet: number | null;
  ordre: OrdreFile;
  /** Faux : ses patients n'apparaissent pas sur la TV. */
  utilise_tv?: boolean;
  absent: boolean;
  /** Absence déclarée à l'accueil, et non un congé posé par le médecin. Inconnue avant la migration 0118. */
  absence_salle?: boolean;
  retour: string | null;
  droits: { statuts: boolean; deplacer: boolean; ajouter: boolean; transferer: boolean; tv: boolean };
}

export interface Seuils {
  retard_min: number;
  attente_surveiller_min: number;
  attente_longue_min: number;
}

/** D'un jour passé, et toujours sans statut final (migration 0119). */
export interface PatientVeille extends PatientSalle {
  /** Une coupure ce jour-là a suspendu le passage en « Non honoré ». */
  coupure: boolean;
}

/** La fin de journée. Absente avant la migration 0119 : rien n'est alors proposé. */
export interface FinDeJournee {
  /** Salles dont l'accueil a signalé une coupure aujourd'hui. */
  signalees: string[];
  /** Par médecin : heure de fermeture « HH:MM », et minutes sans accueil connecté si elles suspendent la règle de minuit. */
  medecins: Record<string, { fermeture: string | null; coupure: number | null }>;
  veille: PatientVeille[];
}

export interface Journee {
  maintenant: string;
  date: string;
  salles: (Seuils & { id: string; nom: string; tv_numero_seul?: boolean; langues?: string[] })[];
  medecins: MedecinSalle[];
  rdvs: PatientSalle[];
  reportes?: PatientReporte[];
  fin?: FinDeJournee;
}

const MINUTE = 60_000;

/** Heure prévue, en millisecondes. */
export const heurePrevue = (p: Pick<PatientSalle, "date" | "heure">): number => Date.parse(`${p.date}T${p.heure}:00Z`);
/** Minutes entières écoulées, jamais négatives. */
export const minutesDepuis = (debut: string | number, maintenant: number): number =>
  Math.max(0, Math.floor((maintenant - (typeof debut === "number" ? debut : Date.parse(debut))) / MINUTE));
/** « 10:55 », à l'heure de Conakry quel que soit le réglage de l'appareil. */
export const heureDe = (instant: string | number): string => new Date(instant).toISOString().slice(11, 16);
/** « 47 min », « 1 h 05 ». */
export const duree = (minutes: number): string =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${`${minutes % 60}`.padStart(2, "0")}`;
/** « 1er appel », « 2e appel ». */
export const rangAppel = (n: number): string => (n <= 1 ? "1er appel" : `${n}e appel`);
export const nomComplet = (p: Pick<PatientSalle, "prenom" | "nom">): string => `${p.prenom} ${p.nom}`.trim() || "Patient";

/* ---- Ordre de la file ------------------------------------------------------ */

/*
 * Chaque patient a un rang : un groupe, puis une heure en secondes.
 * 0 : à son tour. Par heure de rendez-vous ; en retard de 15 min ou plus, par
 *     heure d'arrivée. Ou tous par arrivée, si l'assistante l'a choisi.
 * 1 : sans rendez-vous, par heure d'arrivée.
 * 2 : n'a pas répondu à l'appel, dans l'ordre des renvois.
 * Une place choisie à la main (`position_manuelle`) est un rang, elle aussi.
 */
const GROUPE = 100_000; // plus de secondes que dans une journée
function rangDe(p: PatientSalle, ordre: OrdreFile, retardMin: number): number {
  if (p.position_manuelle !== null) return Number(p.position_manuelle);
  const minuit = Date.parse(`${p.date}T00:00:00Z`);
  const rang = (groupe: number, instant: number) => groupe * GROUPE + (instant - minuit) / 1000;
  const prevue = heurePrevue(p);
  const arrivee = p.arrive_a ? Date.parse(p.arrive_a) : prevue;
  if (p.renvoye_fin_a) return rang(2, Date.parse(p.renvoye_fin_a));
  if (p.sans_rendez_vous) return rang(1, arrivee);
  if (ordre === "arrivee" || arrivee - prevue >= retardMin * MINUTE) return rang(0, arrivee);
  // À heure égale : celui qui occupe le créneau, puis le premier arrivé. Toujours moins d'une seconde d'écart.
  return rang(0, prevue) + (p.occupe_creneau ? 0 : 0.5) + ((arrivee - minuit) / 1000 / GROUPE) * 0.4;
}

/** Le premier arrivé d'abord. De vraies heures : en texte, « 10:00:10.2 » passe avant « 10:00:10 ». */
export const parArrivee = (a: Pick<PatientSalle, "arrive_a">, b: Pick<PatientSalle, "arrive_a">): number =>
  (a.arrive_a ? Date.parse(a.arrive_a) : 0) - (b.arrive_a ? Date.parse(b.arrive_a) : 0);

/** Les patients présents, dans l'ordre où les appeler. Celui qui est appelé n'y est plus. */
export function ordonnerFile(patients: PatientSalle[], ordre: OrdreFile, retardMin: number): PatientSalle[] {
  return patients
    .filter((p) => p.statut === "present")
    .map((p) => ({ p, rang: rangDe(p, ordre, retardMin) }))
    .sort((a, b) => a.rang - b.rang || Number(b.p.occupe_creneau) - Number(a.p.occupe_creneau) || parArrivee(a.p, b.p) || a.p.id.localeCompare(b.p.id))
    .map(({ p }) => p);
}

/**
 * Le rang qui place un patient à la position `vers` (0 : premier) d'une file déjà
 * ordonnée. Juste derrière celui qui le précède : un patient arrivé ensuite ne
 * s'intercale pas. En tête : devant tout le monde, même les rendez-vous plus tôt.
 */
export function positionPour(file: PatientSalle[], id: string, vers: number, ordre: OrdreFile, retardMin: number): number {
  const autres = file.filter((p) => p.id !== id).map((p) => rangDe(p, ordre, retardMin));
  const avant = autres[vers - 1], apres = autres[vers];
  if (avant === undefined) return Math.min(apres ?? 0, 0) - 1;
  return avant + (apres === undefined ? 0.001 : Math.min(0.001, (apres - avant) / 2));
}

/* ---- Attente et retard ------------------------------------------------------- */

export type NiveauAttente = "normale" | "surveiller" | "longue";

export function niveauAttente(minutes: number, s: Seuils): NiveauAttente {
  return minutes >= s.attente_longue_min ? "longue" : minutes >= s.attente_surveiller_min ? "surveiller" : "normale";
}

/** Retard du patient à son arrivée, en minutes ; 0 s'il était à l'heure ou sans rendez-vous. */
export const retardArrivee = (p: PatientSalle): number =>
  p.sans_rendez_vous || !p.arrive_a ? 0 : minutesDepuis(heurePrevue(p), Date.parse(p.arrive_a));

/**
 * Retard du cabinet, lu sur le prochain patient à recevoir : depuis son heure de
 * rendez-vous ou son arrivée, la plus tardive des deux.
 */
export function retardCabinet(prochain: PatientSalle | undefined, maintenant: number): number {
  if (!prochain?.arrive_a || prochain.sans_rendez_vous) return 0;
  return minutesDepuis(Math.max(heurePrevue(prochain), Date.parse(prochain.arrive_a)), maintenant);
}

/** Le nom du médecin d'avant le transfert, s'il fait partie de ceux que l'on voit. */
export const medecinOrigine = (p: PatientSalle, medecins: MedecinSalle[]): string | undefined =>
  medecins.find((m) => m.id === p.medecin_origine_id)?.nom;

/* ---- Listes du jour ------------------------------------------------------------ */

/** Pas encore arrivé, et l'heure est dépassée du délai réglé. Déduit, jamais stocké. */
export const aQualifier = (p: PatientSalle, maintenant: number, retardMin: number): boolean =>
  (p.statut === "confirme" || p.statut === "en_attente") && maintenant - heurePrevue(p) >= retardMin * MINUTE;

const TERMINES: StatutSalle[] = ["honore", "absent", "annule", "parti"];

export function listesDuJour(patients: PatientSalle[], maintenant: number, retardDe: (medecin: string) => number) {
  const pasArrives = patients
    .filter((p) => p.statut === "confirme" || p.statut === "en_attente")
    .sort((a, b) => a.heure.localeCompare(b.heure) || a.id.localeCompare(b.id));
  const enRetard = (p: PatientSalle) => aQualifier(p, maintenant, retardDe(p.medecin_id));
  return {
    qualifier: pasArrives.filter(enRetard),
    attendus: pasArrives.filter((p) => !enRetard(p)),
    termines: patients.filter((p) => TERMINES.includes(p.statut)).sort((a, b) => b.heure.localeCompare(a.heure) || a.id.localeCompare(b.id)),
  };
}

export interface EtatMedecin {
  medecin: MedecinSalle;
  seuils: Seuils;
  appel: PatientSalle | undefined;
  consultation: PatientSalle | undefined;
  file: PatientSalle[];
  /** Présents pas encore entrés, l'appelé compris. */
  enAttente: number;
}

export function etatsMedecins(j: Journee): EtatMedecin[] {
  return j.medecins.map((medecin) => {
    const seuils = j.salles.find((s) => s.id === medecin.salle_id) ?? { retard_min: 15, attente_surveiller_min: 20, attente_longue_min: 40 };
    const siens = j.rdvs.filter((p) => p.medecin_id === medecin.id);
    const appel = siens.find((p) => p.statut === "appele");
    const file = ordonnerFile(siens, medecin.ordre, seuils.retard_min);
    return {
      medecin, seuils, appel, file, consultation: siens.find((p) => p.statut === "en_consultation"),
      enAttente: file.length + (appel ? 1 : 0),
    };
  });
}

/* ---- Clôture ------------------------------------------------------------------- */

export type StatutFinal = "honore" | "absent" | "parti";
const SANS_FIN: StatutSalle[] = ["confirme", "present", "appele", "en_consultation"];
/** Encore à clore : une demande jamais confirmée ne l'est pas, elle expire sans absence. */
export const sansStatutFinal = (p: PatientSalle): boolean => SANS_FIN.includes(p.statut);

/** Ce qu'on peut choisir. Un patient jamais enregistré a pu venir pendant une coupure. */
export const finsPossibles = (p: PatientSalle): StatutFinal[] =>
  p.statut === "en_consultation" ? ["honore"] : p.statut === "confirme" ? ["absent", "honore"] : p.arrive_a ? ["honore", "parti"] : ["honore"];

/** Le choix proposé d'office. Après une coupure, jamais « Non honoré ». */
export const finProposee = (p: PatientSalle, suspendu: boolean): StatutFinal | null =>
  p.statut === "en_consultation" ? "honore" : p.statut === "confirme" && !suspendu ? "absent" : null;

export interface Cloture {
  patients: PatientSalle[];
  /** Attendus plus tard dans la journée. */
  futurs: number;
  /** Demandes passées que personne n'a confirmées. */
  demandes: number;
  /** Les médecins des patients à clore ont tous fini leur journée. */
  heure: boolean;
}

/** Les patients du jour à clore, pour les médecins dont on gère les statuts. */
export function aCloturer(j: Journee, maintenant: number): Cloture {
  const etats = etatsMedecins(j).filter((e) => e.medecin.droits.statuts);
  const patients: PatientSalle[] = [];
  let futurs = 0, demandes = 0;
  for (const { medecin, seuils } of etats) {
    for (const p of j.rdvs.filter((x) => x.medecin_id === medecin.id)) {
      const passe = aQualifier(p, maintenant, seuils.retard_min);
      if (p.statut === "en_attente" && passe) demandes++;
      else if ((p.statut === "confirme" || p.statut === "en_attente") && !passe) futurs++;
      else if (sansStatutFinal(p)) patients.push(p);
    }
  }
  patients.sort((a, b) => a.heure.localeCompare(b.heure) || a.id.localeCompare(b.id));
  const fermetures = etats.map((e) => j.fin?.medecins[e.medecin.id]?.fermeture).filter((h) => h != null).sort();
  return { patients, futurs, demandes, heure: fermetures.length > 0 && heureDe(maintenant) >= fermetures.at(-1)! };
}

/** La règle de minuit est-elle suspendue pour ce médecin, d'après ce que l'on sait maintenant ? */
export const suspendu = (j: Journee, medecin: MedecinSalle, coupe: boolean): boolean =>
  coupe || medecin.absent || !!j.fin?.signalees.includes(medecin.salle_id) || !!j.fin?.medecins[medecin.id]?.coupure;

/** Remplace les lignes que le serveur vient de rendre, sans perdre le nom ni le motif. */
export function fusionner(j: Journee, lignes: (Partial<PatientSalle> & { id: string })[]): Journee {
  const parId = new Map(lignes.map((l) => [l.id, l]));
  // Reporté à un autre jour, il quitte la liste.
  return {
    ...j, rdvs: j.rdvs.map((p) => (parId.has(p.id) ? { ...p, ...parId.get(p.id) } : p)).filter((p) => p.date === j.date),
    ...(j.fin && { fin: { ...j.fin, veille: j.fin.veille.map((p) => (parId.has(p.id) ? { ...p, ...parId.get(p.id) } : p)).filter((p) => sansStatutFinal(p) || p.conflit) } }),
  };
}
