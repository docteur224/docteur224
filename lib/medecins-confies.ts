"use client";

import { useEffect, useState } from "react";
import type { PeriodeAbsence, EtatCreneau } from "@/lib/donnees";
import { colonnesPermissions, COLONNE_PERMISSION, PERMISSIONS_ASSISTANT, type PermissionAssistant } from "@/lib/permissions-assistant";
import { creneauxDuJour, type CreneauAgenda, type RdvAgenda } from "@/lib/pro";
import { appeler, type MedecinConfie } from "@/lib/salle-attente/donnees";

/*
 * Une assistante au service de plusieurs médecins (migrations 0112 et 0116).
 *
 * Le médecin principal garde les lectures d'avant, sous RLS. Les autres se
 * lisent et se traitent par des fonctions de la base, qui vérifient le droit
 * accordé par CE médecin.
 */

/* ---- L'agenda d'un médecin qui n'est pas le principal ------------------------------- */

/** Ce que l'assistante voit d'un rendez-vous confié : ni téléphone, ni adresse, ni dossier. */
export type RdvConfie = Pick<RdvAgenda, "id" | "date" | "heure" | "motif" | "statut" | "lieu" | "beneficiaire">;

interface AgendaConfie {
  plages: { jour_semaine: number; heure_debut: string; heure_fin: string }[];
  exceptions: { date: string; heure: string; etat: EtatCreneau }[];
  absences: PeriodeAbsence[];
  rdvs: RdvConfie[];
}
const VIDE: AgendaConfie = { plages: [], exceptions: [], absences: [], rdvs: [] };

/** `medecin` null : rien à lire, c'est le médecin principal qui est affiché. */
export function useAgendaConfie(medecin: string | null, debut: string, fin: string) {
  const [version, setVersion] = useState(0);
  const [lu, setLu] = useState<{ cle: string; agenda: AgendaConfie | null } | null>(null);
  const cle = medecin && `${medecin}|${debut}|${fin}`;
  useEffect(() => {
    if (!cle) return;
    let actif = true;
    const [p_medecin, p_debut, p_fin] = cle.split("|");
    appeler<AgendaConfie>("agenda_confie", { p_medecin, p_debut, p_fin }).then((r) => {
      if (actif) setLu({ cle, agenda: r.valeur ?? null });
    });
    return () => { actif = false; };
  }, [cle, version]);

  const aJour = lu !== null && lu.cle === cle;
  const agenda = (aJour && lu.agenda) || VIDE;
  return {
    chargement: !!cle && !aJour,
    erreur: aJour && !lu.agenda,
    rdvs: agenda.rdvs,
    creneauxJour: (dateISO: string): CreneauAgenda[] => creneauxDuJour(
      dateISO, agenda.rdvs, agenda.plages, new Map(agenda.exceptions.map((e) => [`${e.date}|${e.heure}`, e.etat])), agenda.absences
    ),
    recharger: () => setVersion((v) => v + 1),
  };
}

const modifier = async (p_rdv: string, p_geste: "annuler" | "deplacer", plus: Record<string, string>): Promise<{ erreur?: string }> => {
  const { erreur } = await appeler("modifier_rdv_confie", { p_rdv, p_geste, ...plus });
  return erreur ? { erreur } : {};
};
export const annulerRdvConfie = (rdv: string, motif: string) => modifier(rdv, "annuler", { p_motif: motif });
export const deplacerRdvConfie = (rdv: string, date: string, heure: string) => modifier(rdv, "deplacer", { p_date: date, p_heure: heure });

export const aLeDroit = (m: Pick<MedecinConfie, "droits"> | undefined, permission: PermissionAssistant): boolean =>
  !!m?.droits[COLONNE_PERMISSION[permission]];

export const repondreAuMedecin = (medecin: string, accepter: boolean) =>
  appeler<null>("repondre_invitation_medecin", { p_medecin: medecin, p_accepter: accepter });

/* ---- L'équipe, vue du médecin --------------------------------------------------------- */

export interface AssistantEnPlus {
  id: string;
  nomComplet: string;
  email: string;
  /** Le compte lui-même est ouvert. */
  actif: boolean;
  statut: "invite" | "accepte";
  droits: Record<string, boolean>;
  cles: PermissionAssistant[];
}

/** Les personnes qui aident aussi un autre médecin. Vide si la base ne connaît pas encore cette liste. */
export function useEquipeEnPlus(actif: boolean) {
  const [version, setVersion] = useState(0);
  const [equipe, setEquipe] = useState<AssistantEnPlus[]>([]);
  useEffect(() => {
    if (!actif) return;
    let monte = true;
    appeler<{ id: string; nom: string; prenom: string; email: string; compte: string; statut: "invite" | "accepte"; droits: Record<string, boolean> }[]>(
      "mon_equipe_en_plus"
    ).then((r) => {
      if (monte && r.valeur) setEquipe(r.valeur.map((x) => ({
        id: x.id, email: x.email, statut: x.statut, droits: x.droits, actif: x.compte === "actif",
        nomComplet: `${x.prenom} ${x.nom}`.trim() || x.email,
        cles: PERMISSIONS_ASSISTANT.filter((c) => x.droits[COLONNE_PERMISSION[c]]),
      })));
    });
    return () => { monte = false; };
  }, [actif, version]);
  return { equipe, recharger: () => setVersion((v) => v + 1) };
}

export const inviterAssistante = (email: string, permissions: string[]) =>
  appeler<string>("inviter_assistante", { p_email: email, p_permissions: colonnesPermissions(permissions) });

/** Les droits que cet écran ne montre pas encore (transfert, TV) sont renvoyés tels quels. */
export const reglerPermissions = async (a: AssistantEnPlus, permissions: string[]): Promise<{ erreur?: string }> => {
  const { erreur } = await appeler("regler_permissions_assistante", {
    p_assistante: a.id, p_permissions: { ...a.droits, ...colonnesPermissions(permissions) },
  });
  return erreur ? { erreur } : {};
};
export const retirerAssistante = (id: string) => appeler<boolean>("retirer_assistante", { p_assistante: id });
