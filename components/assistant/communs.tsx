"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Bouton, Message, Statut, type Ton } from "@/components/vitalis/base";
import {
  Ban, CalendarCheck, CalendarX, Check, CircleHelp, Clock, Lock, UserCheck, UserX, type Icone,
} from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { depuisISO, versISO } from "@/lib/dates";
import { chargerIndisponibilites } from "@/lib/donnees";
import { CATALOGUE_ASSISTANT, type PermissionAssistant } from "@/lib/permissions-assistant";
import { useAgenda, useContextePro } from "@/lib/pro";
import { libelleStatut, statutAffiche, type StatutAffiche } from "@/lib/statuts-rdv";

/* Ce que partagent les écrans de l'espace assistant(e). */

/* ---- Statut d'un rendez-vous ------------------------------------------------ */

const STATUTS: Record<StatutAffiche, [ton: Ton, icone: Icone]> = {
  en_attente: ["attente", Clock],
  confirme: ["succes", Check],
  present: ["info", UserCheck],
  honore: ["succes", CalendarCheck],
  absent: ["danger", UserX],
  annule: ["neutre", Ban],
  a_qualifier: ["attente", CircleHelp],
  expiree: ["neutre", CalendarX],
};

/** Statut affiché, déduction « À qualifier » comprise (lib/statuts-rdv). */
export function StatutRdv({ rdv }: { rdv: { date: string; heure: string; statut: string } }) {
  const etat = statutAffiche(rdv);
  const [ton, icone] = STATUTS[etat] ?? ["neutre", CircleHelp];
  return <Statut ton={ton} icone={icone}>{libelleStatut(etat)}</Statut>;
}

/* ---- Permissions -------------------------------------------------------------- */

const titrePermission = (cle: PermissionAssistant) => CATALOGUE_ASSISTANT.find((p) => p.cle === cle)!.titre;

/**
 * Bouton d'une action soumise à permission. Refusée, elle reste visible avec un
 * cadenas et dit pourquoi au clic ; la base, elle, refuse quoi qu'il arrive.
 */
export function BoutonPermis({ permission, onClick, ...reste }: ComponentProps<typeof Bouton> & { permission: PermissionAssistant }) {
  const { permissions } = useContextePro();
  if (permissions[permission]) return <Bouton onClick={onClick} {...reste} />;
  return (
    <Bouton
      {...reste} aria-disabled icone={Lock}
      onClick={() => notifier(
        `Action refusée : la permission « ${titrePermission(permission)} » ne vous a pas été accordée par le médecin.`, "erreur"
      )}
    />
  );
}

/** Sans « Voir l'agenda », une liste courte n'est pas une journée calme : le dire. */
export function AgendaRestreint() {
  const { role, permissions } = useContextePro();
  if (role === null || permissions.voirAgenda) return null;
  return (
    <Message ton="attente" titre="L’agenda du médecin ne vous est pas ouvert">
      Seuls les rendez-vous que vous avez réservés vous-même s’affichent ici. Pour voir les autres, demandez au médecin la
      permission « {titrePermission("voirAgenda")} ».
    </Message>
  );
}

/* ---- Agenda ---------------------------------------------------------------------- */

/**
 * `useAgenda`, sans repasser par l'écran de chargement après chaque action : la
 * liste connue reste en place jusqu'à l'arrivée de la suivante.
 */
export function useAgendaAssistant(joursAvance: number, joursRecul: number) {
  const { medecinId } = useContextePro();
  const agenda = useAgenda(medecinId ?? undefined, joursAvance, joursRecul);
  const cle = `${medecinId}|${joursAvance}|${joursRecul}`;
  const [garde, setGarde] = useState<{ cle: string; agenda: typeof agenda } | null>(null);
  if (!agenda.chargement && garde?.agenda.rdvs !== agenda.rdvs) setGarde({ cle, agenda });
  if (agenda.chargement && garde?.cle === cle && !garde.agenda.erreur) {
    return { ...agenda, chargement: false, rdvs: garde.agenda.rdvs, creneauxJour: garde.agenda.creneauxJour };
  }
  return agenda;
}

/**
 * Bornes de lecture autour de la semaine d'une date, pour `useAgendaAssistant` :
 * une date lointaine, passée ou future, se lit aussi sûrement qu'aujourd'hui.
 * Un jour de marge de chaque côté.
 */
export function bornesSemaine(dateISO: string): [joursAvance: number, joursRecul: number] {
  const jour = depuisISO(dateISO);
  const ecart = Math.round((jour.getTime() - depuisISO(versISO(new Date())).getTime()) / 86400000);
  const lundi = ecart - ((jour.getDay() + 6) % 7);
  return [lundi + 7, 1 - lundi];
}

/**
 * Créneaux d'un jour, justes même sans « Voir l'agenda » : la base cache alors
 * les rendez-vous des autres, et leurs créneaux passeraient pour libres. La
 * fonction publique des disponibilités, sans aucun nom, dit lesquels sont pris.
 */
export function useCreneauxDuJour(dateISO: string) {
  const { medecinId, role, permissions, chargement: contexte } = useContextePro();
  const agenda = useAgendaAssistant(...bornesSemaine(dateISO));
  const [version, setVersion] = useState(0);
  const [lu, setLu] = useState<{ cle: string; pris: Set<string> | null } | null>(null);
  const cle = role !== null && !permissions.voirAgenda && medecinId ? `${medecinId}|${dateISO}` : null;

  useEffect(() => {
    if (!cle) return;
    let actif = true;
    const [medecin, date] = cle.split("|");
    chargerIndisponibilites(medecin, date, date).then(
      (etats) => [...etats].flatMap(([quand, etat]) => (etat === "reserve" ? [quand.split("|")[1]] : [])),
      () => null
    ).then((heures) => {
      if (actif) setLu({ cle, pris: heures && new Set(heures) });
    });
    return () => {
      actif = false;
    };
  }, [cle, version]);

  const aJour = cle === null || lu?.cle === cle;
  const pris = cle !== null && aJour ? lu?.pris : null;
  // Compte sans médecin rattaché : rien ne viendra, ne pas attendre sans fin.
  const sansMedecin = !contexte && !medecinId;
  return {
    chargement: !sansMedecin && (role === null || agenda.chargement || !aJour),
    erreur: sansMedecin || agenda.erreur || (cle !== null && aJour && !pris),
    creneaux: agenda.creneauxJour(dateISO).map((c) => (pris?.has(c.heure) ? { ...c, statut: "reserve" as const } : c)),
    recharger: () => {
      agenda.recharger();
      setVersion((v) => v + 1);
    },
  };
}

/** Messages bruts de la base ou du navigateur, traduits. */
export function lisible(erreur: string): string {
  if (/row-level security/.test(erreur)) return "Action refusée : le médecin ne vous a pas accordé cette permission.";
  if (/uniq_rdv_creneau_actif|duplicate key/.test(erreur)) return "Ce créneau vient d’être réservé. Choisissez-en un autre.";
  if (/fetch|network/i.test(erreur)) return "La connexion a échoué. Vérifiez votre réseau, puis réessayez.";
  return erreur;
}

/**
 * Laisse passer un envoi à la fois. Un second appui dans le même instant
 * précède le rendu qui aurait bloqué le bouton : l'état seul ne suffit pas.
 */
export function useVerrou() {
  const occupe = useRef(false);
  return async (envoi: () => Promise<void>) => {
    if (occupe.current) return;
    occupe.current = true;
    try {
      await envoi();
    } finally {
      occupe.current = false;
    }
  };
}

type Resultat = { erreur?: string; previenu?: boolean };

/** Exécute une action à la fois, et en annonce le résultat. */
export function useGeste(apres: () => void) {
  const [enCours, setEnCours] = useState<string | null>(null);
  const occupe = useRef(false);
  /** `cle` désigne le bouton à montrer en cours. */
  async function faire(cle: string, action: () => Promise<Resultat>, succes: (r: Resultat) => string): Promise<boolean> {
    if (occupe.current) return false;
    occupe.current = true;
    setEnCours(cle);
    const res: Resultat = await action().catch((e: Error) => ({ erreur: e.message || "L’opération n’a pas abouti." }));
    occupe.current = false;
    setEnCours(null);
    if (res.erreur) {
      notifier(lisible(res.erreur), "erreur");
      return false;
    }
    notifier(succes(res));
    apres();
    return true;
  }
  return { enCours, faire };
}

/* ---- Carte d'un rendez-vous ---------------------------------------------------------- */

/** À placer dans `<div className="vt-rdvs"><ul>…</ul></div>`. */
export function CarteRdv({ heure, nom, detail, statut, actions, children }: {
  heure: string;
  nom: string;
  detail: ReactNode;
  statut?: ReactNode;
  actions?: ReactNode;
  /** Panneau ouvert sous les boutons. */
  children?: ReactNode;
}) {
  return (
    <li className="vt-rdv">
      <div className="vt-rdv-tete">
        <b className="vt-rdv-heure vt-num">{heure}</b>
        <div className="vt-coupe">
          <p className="vt-fort">{nom}</p>
          <p className="vt-meta">{detail}</p>
        </div>
        {statut}
      </div>
      {actions && <div className="vt-rdv-actions" role="group" aria-label={`Actions, rendez-vous de ${heure}`}>{actions}</div>}
      {children}
    </li>
  );
}
