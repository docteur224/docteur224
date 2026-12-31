import type { NiveauAttente, StatutSalle } from "@/lib/salle-attente/regles";

/** Tous les textes de la salle d'attente, au même endroit pour une traduction future. */

export const NIVEAU: Record<NiveauAttente, string> = { normale: "Normale", surveiller: "À surveiller", longue: "Trop longue" };

export const STATUT_TERMINE: Partial<Record<StatutSalle, string>> = {
  honore: "Honoré", absent: "Non honoré", annule: "Annulé", parti: "Parti",
};

/** Le geste, pour en reparler après une coupure. */
export const NOM_GESTE: Record<string, string> = {
  salle_arriver: "Présent", salle_annuler_arrivee: "Annuler l’arrivée", salle_modifier_arrivee: "Modifier l’heure d’arrivée",
  salle_appeler: "Appeler", salle_ne_repond_pas: "Ne répond pas", salle_faire_entrer: "Faire entrer", salle_terminer: "Terminée",
  salle_marquer_parti: "Marquer parti", salle_marquer_non_honore: "Non honoré", salle_annuler: "Annuler le rendez-vous",
  salle_corriger: "Corriger", salle_sans_rendez_vous: "Patient sans rendez-vous", salle_defaire: "Revenir en arrière",
  regler_medecin_salle: "Ordre de la file",
};

export const T = {
  titre: "Salle d’attente",
  sansRdv: "Patient sans rendez-vous",
  tous: "Tous les médecins",
  enAttente: "en attente",
  cabinet: (n: number) => `Cabinet ${n}`,
  annonce: (ticket: string | null, prenom: string, lieu: string) => `«\u00a0${[ticket && `Ticket\u00a0${ticket}`, prenom, lieu].filter(Boolean).join(", ")}\u00a0»`,

  appeler: "Appeler",
  rappeler: "Rappeler",
  faireEntrer: "Faire entrer",
  neRepondPas: "Ne répond pas",
  terminee: "Terminée",
  present: "Présent",
  nonHonore: "Non honoré",
  annuler: "Annuler",
  corriger: "Corriger",
  modifierArrivee: "Modifier l’heure d’arrivée",
  annulerArrivee: "Annuler l’arrivée",
  marquerParti: "Marquer parti",
  garderEnFile: "Garder en fin de file",

  fait: {
    arrive: (nom: string, heure: string) => `${nom} : arrivée enregistrée à ${heure}.`,
    appele: (nom: string, remplace?: string) => `${nom} est appelé(e).${remplace ? ` ${remplace} reprend sa place.` : ""}`,
    entre: (nom: string, termine?: string) => `${nom} est en consultation.${termine ? ` ${termine} : honoré.` : ""}`,
    renvoye: (nom: string) => `${nom} passe en fin de file.`,
    termine: (nom: string) => `Consultation terminée : ${nom}.`,
    parti: (nom: string) => `${nom} : parti(e) sans consulter.`,
    nonHonore: (nom: string) => `${nom} : rendez-vous non honoré.`,
    annule: (nom: string) => `Rendez-vous annulé : ${nom}.`,
    corrige: (nom: string) => `Statut corrigé : ${nom}.`,
    arriveeModifiee: (nom: string, heure: string) => `${nom} : arrivée à ${heure}.`,
    arriveeAnnulee: (nom: string) => `Arrivée annulée : ${nom}.`,
    ajoute: (nom: string, ticket: string | null) => `${nom} est dans la file${ticket ? `, ticket ${ticket}` : ""}.`,
    retabli: "C’est annulé.",
  },
  erreurs: {
    reseau: "La connexion a échoué, rien n’a été enregistré. Vérifiez votre réseau, puis réessayez.",
    droit: (permission: string) => `Action refusée : la permission « ${permission} » ne vous a pas été accordée par ce médecin.`,
    indisponible: "La salle d’attente n’est pas disponible pour le moment.",
    stockage: "Connexion coupée, et cet appareil ne peut rien garder : l’action n’est pas enregistrée. Libérez de la place, ou notez-la sur papier.",
  },
  horsLigne: {
    titre: (heure: string) => `Hors connexion depuis ${heure}`,
    continuer: "Continuez normalement : vos actions sont gardées sur cet appareil et partiront au retour du réseau.",
    aEnvoyer: (n: number) => (n > 1 ? `${n} actions à envoyer.` : n === 1 ? "1 action à envoyer." : "Aucune action à envoyer."),
    envoi: (n: number) => (n > 1 ? `Envoi de ${n} actions…` : "Envoi d’une action…"),
    envoyes: (n: number, depasses: number) => [
      `Connexion revenue : ${n > 1 ? `${n} actions envoyées` : "1 action envoyée"}.`,
      depasses > 0 && `${depasses > 1 ? `${depasses} étaient déjà dépassées` : "1 était déjà dépassée"} par un autre appareil.`,
    ].filter(Boolean).join(" "),
    refuses: "Actions qui n’ont pas pu être enregistrées",
    note: "C’est noté",
    trancher: "Quel statut est le bon ?",
    dUnAutre: (n: number) =>
      `${n > 1 ? `${n} actions d’un autre compte attendent` : "Une action d’un autre compte attend"} sur cet appareil. Elles partiront quand cette personne se reconnectera ici.`,
    rechercheCoupee: "Hors connexion, les patients déjà suivis ne peuvent pas être retrouvés : une nouvelle fiche sera ouverte.",
    deconnexion: (n: number) =>
      `${n > 1 ? `${n} actions de la salle d’attente ne sont pas encore enregistrées` : "1 action de la salle d’attente n’est pas encore enregistrée"}. Attendez le retour du réseau ou ouvrez la salle d’attente, puis déconnectez-vous.`,
  },
} as const;
