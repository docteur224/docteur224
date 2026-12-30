import { createContext, useContext, useEffect, useId, type ComponentType } from "react";
import type { ContextePro, DossierPatient } from "@/lib/pro";

/*
 * Ce que la fiche patient transmet à chacun de ses modules.
 *
 * Un module ne relit ni l'URL ni la session : tout ce dont il a besoin pour
 * savoir QUI il affiche et COMMENT rendre compte d'un geste passe par ici.
 * C'est ce qui permet d'en ajouter un sans toucher à la page.
 */
export interface ContexteFiche {
  /** « c-<uuid> », « p-<uuid> » ou « s-<uuid> », tel que dans l'URL. */
  cle: string;
  /**
   * Destinataire possible d'un document ou d'un message. `undefined` pour une
   * fiche créée au cabinet : sans compte, le patient n'a pas d'espace où
   * recevoir quoi que ce soit.
   */
  pour: { patientId?: string; procheId?: string } | undefined;
  dossier: DossierPatient | null;
  /** Rendez-vous pas encore lus, ou non lus : `dossier.rdvs` est alors vide faute de réponse. */
  chargementRdvs: boolean;
  erreurRdvs: boolean;
  rechargerRdvs: () => void;
  /** Relit allergies et antécédents après un échec, sans fermer ce qui est ouvert. */
  relireInfos: () => Promise<void>;
  nomComplet: string;
  medecinId: string | null;
  /** Le praticien connecté, pour pré-remplir certificats et arrêts de travail. */
  medecin: { nom: string; specialite: string } | null;
  role: ContextePro["role"];
  annoncer: (message: string) => void;
  signalerEchec: (message: string) => void;
  /**
   * Compteur de changements d'un module. Un module l'incrémente après une
   * écriture (`signalerChangement`) ; son compteur d'onglet, qui en dépend,
   * se recharge sans que la page ait à savoir ce qui a changé.
   */
  revision: (module: string) => number;
  signalerChangement: (module: string) => void;
}

export interface ModuleFiche {
  /** Identifiant stable : c'est lui qui paraît dans l'URL (`?tab=`). */
  id: string;
  libelle: string;
  /** Libellé de l'onglet sur téléphone. */
  libelleCourt: string;
  /** Le contenu de l'onglet, chargé à la première ouverture. */
  Composant: ComponentType<{ ctx: ContexteFiche }>;
  /** Le module n'est proposé qu'à qui y a droit (ex. : le médecin, pas l'assistant). */
  permission?: (ctx: ContexteFiche) => boolean;
}

/** Fourni par la page du dossier, qui garde la saisie quand on veut en sortir. */
export const SignalerSaisie = createContext<(cle: string, enCours: boolean) => void>(() => {});

/**
 * Une saisie de ce dossier n'est pas enregistrée : changer de patient, suivre
 * un lien ou revenir en arrière demandera d'abord confirmation.
 */
export function useSaisieEnCours(enCours: boolean) {
  const signaler = useContext(SignalerSaisie);
  const cle = useId();
  useEffect(() => {
    signaler(cle, enCours);
    return () => signaler(cle, false);
  }, [signaler, cle, enCours]);
}
