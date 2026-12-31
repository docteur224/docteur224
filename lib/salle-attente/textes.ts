import type { NiveauAttente, StatutSalle } from "@/lib/salle-attente/regles";

/** Tous les textes de la salle d'attente, au même endroit pour une traduction future. */

export const NIVEAU: Record<NiveauAttente, string> = { normale: "Normale", surveiller: "À surveiller", longue: "Trop longue" };

export const STATUT_TERMINE: Partial<Record<StatutSalle, string>> = {
  honore: "Honoré", absent: "Non honoré", annule: "Annulé", parti: "Parti",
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
  },
} as const;
