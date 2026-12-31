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
  tv: {
    afficher: "Afficher sur la TV",
    enMarche: "TV : appels affichés",
    envoye: "Appel envoyé à la TV.",
    sansVoix: "Appel envoyé à la TV, sans annonce vocale.",
    rouvrir: "Rouvrir sur la TV",
    sansTv: "Continuer sans TV",
    perdue: {
      titre: "La TV n’affiche plus les appels",
      texte: "Appelez les patients à voix haute : la phrase à dire s’affiche à chaque appel.",
    },
    debranchee: {
      titre: "La TV n’est plus un écran séparé",
      texte: "Rebranchez-la, puis choisissez « Étendre » (Windows + P). Jamais « Dupliquer » : la salle verrait les noms et les motifs. En attendant, appelez les patients à voix haute.",
    },
    aDemarrer: "Le son de la TV est bloqué par le navigateur : cliquez sur « Démarrer » sur la TV.",
    fenetre: {
      sousTitre: "La salle voit le ticket, le prénom et l’initiale. Fonctionne sans internet, par câble HDMI.",
      enMarche: "Les appels s’affichent sur la TV.",
      etapes: [
        "Branchez la TV à l’ordinateur.",
        "Appuyez sur Windows + P, puis choisissez « Étendre ».",
        "Cliquez sur « Afficher sur la TV », et acceptez si le navigateur demande l’autorisation.",
        "Sur la TV, cliquez sur « Plein écran ». Si la fenêtre est restée ici, glissez-la d’abord vers la TV.",
      ],
      dupliquer: "Ne choisissez jamais « Dupliquer » : la salle verrait les noms et les motifs.",
      montre: (noms: string[]) => `Patients montrés : ${noms.join(", ")}.`,
      exclus: (noms: string[]) => `Pas sur la TV, à appeler à voix haute : ${noms.join(", ")}.`,
      un_seul_ecran: "Aucun deuxième écran détecté : l’écran d’appel n’a pas été ouvert. Branchez la TV, appuyez sur Windows + P, choisissez « Étendre », puis réessayez.",
      bloquee: "Le navigateur a bloqué la fenêtre. Cliquez une seconde fois, ou autorisez les fenêtres de ce site.",
      placee: "Écran d’appel ouvert sur la TV. Cliquez-y sur « Plein écran ».",
      aGlisser: "Glissez la fenêtre vers la TV, puis cliquez-y sur « Plein écran ».",
      arreter: "Arrêter l’affichage",
      arretee: "La TV n’est plus utilisée. Appelez les patients à voix haute.",
    },
    reglages: {
      titre: "TV et annonces",
      description: "Facultatif. Une TV branchée à l’ordinateur de l’accueil peut montrer les appels.",
      numeroSeul: "Afficher le numéro seul",
      numeroSeulAide: "Sans le prénom ni l’initiale du nom.",
      langues: "Langues de l’annonce",
      languesAide: "Chaque appel est annoncé dans les langues cochées, l’une après l’autre. Une langue sans enregistrement est sautée : le carillon et l’écran restent.",
      toutes: "Toutes les langues",
      uneAuMoins: "Gardez au moins une langue.",
      medecins: "Médecins montrés sur la TV",
      medecin: (nom: string) => `Patients de ${nom} sur la TV`,
      mesPatients: "Mes patients sur la TV",
      mesPatientsAide: "Éteint : ils sont appelés à voix haute et n’apparaissent pas à l’écran.",
      nomsLangues: { fr: "Français", sus: "Soussou", ff: "Poular", man: "Malinké" },
    },
    ecran: {
      aVous: "C’est à vous",
      rappel: (n: number) => `C’est à vous, ${n}e appel`,
      appeleA: (heure: string) => `Appelé à ${heure}`,
      ensuite: "Ensuite",
      personne: "Personne pour le moment",
      bienvenue: "Bienvenue",
      attendez: "Installez-vous. Votre numéro s’affichera ici quand ce sera votre tour.",
      accueil: "Vous venez d’arriver ? Présentez-vous à l’accueil. L’ordre peut changer en cas d’urgence.",
      absents: (noms: string[]) => `${noms.length > 1 ? "Absents" : "Absent"} aujourd’hui : ${noms.join(", ")}. Renseignez-vous à l’accueil.`,
      perdue: (heure: string) => `Connexion perdue. Affichage de ${heure}. Écoutez les appels de l’accueil.`,
      demarrer: "Démarrer",
      pleinEcran: "Plein écran",
      couperSon: "Couper le son",
      remettreSon: "Remettre le son",
    },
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
