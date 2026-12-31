"use client";

import type { ReactNode } from "react";
import AssistantShell from "@/components/assistant/AssistantShell";
import MesMedecins from "@/components/assistant/MesMedecins";
import { Adresse, Attente, BoutonLien, Carte, EnTetePage, Message, Statut } from "@/components/vitalis/base";
import { CircleUser, Lock } from "@/components/vitalis/icones";
import { useProfilConnecte } from "@/lib/patient";
import { useContextePro, type PermissionsAssistante } from "@/lib/pro";
import { formatTelephone } from "@/lib/rdv-utils";

/* Profil et permissions accordées par le médecin, en lecture seule. */

const PERMISSIONS: [cle: keyof PermissionsAssistante, titre: string][] = [
  ["voirAgenda", "Voir l’agenda"],
  ["confirmerAnnuler", "Confirmer / annuler les rendez-vous"],
  ["reprogrammer", "Reprogrammer un rendez-vous"],
  ["creerRdv", "Créer un rendez-vous pour un patient"],
  ["messagerie", "Messagerie patients"],
  ["gererCreneaux", "Ouvrir / fermer des créneaux"],
];
/** Montrées une fois accordées : elles n'ont de sens qu'avec une salle d'attente ouverte. */
const DE_LA_SALLE: typeof PERMISSIONS = [
  ["gererTv", "Gérer la TV de la salle d’attente"],
  ["transferer", "Transférer et déclarer absent"],
];

export default function CompteAssistant() {
  const { permissions, medecin, role, chargement: contexte } = useContextePro();
  const { profil } = useProfilConnecte();

  const ligne = (libelle: string, valeur: ReactNode) => (
    <div><dt>{libelle}</dt><dd className="vt-fort">{valeur}</dd></div>
  );
  return (
    <AssistantShell>
      <EnTetePage titre="Mes permissions" description="Vos informations et ce que le médecin vous a accordé">
        <BoutonLien icone={CircleUser} href="/espace-assistant/mon-compte">Mon compte</BoutonLien>
      </EnTetePage>
      <MesMedecins />
      <div className="vt-duo">
        <Carte titre="Mes permissions" description="Définies par votre médecin principal. Vous ne pouvez pas les modifier vous-même.">
          {role === null ? <Attente hauteur={240} /> : (
            <ul>
              {[...PERMISSIONS, ...DE_LA_SALLE.filter(([cle]) => permissions[cle])].map(([cle, titre]) => (
                <li key={cle} className="vt-reglage">
                  <div>{titre}</div>
                  {permissions[cle] ? <Statut ton="succes">Autorisé</Statut> : <Statut ton="danger">Interdit</Statut>}
                </li>
              ))}
              {["Voir les dossiers médicaux", "Voir les paiements et revenus"].map((titre) => (
                <li key={titre} className="vt-reglage">
                  <div>{titre}</div>
                  <Statut ton="danger" icone={Lock}>Interdit</Statut>
                </li>
              ))}
            </ul>
          )}
          <div className="vt-bloc-suivant">
            <Message ton="neutre">
              Les dossiers médicaux et les données financières restent réservés au médecin, quelles que soient les permissions accordées.
            </Message>
          </div>
        </Carte>
        <Carte titre="Mon profil">
          {!profil || contexte ? <Attente hauteur={160} /> : (
            <dl className="vt-recap">
              {ligne("Nom complet", `${profil.prenom} ${profil.nom}`.trim() || "—")}
              {ligne("Rôle", role === "medecin" ? "Médecin" : "Assistant(e)")}
              {ligne("Téléphone", profil.telephone ? formatTelephone(profil.telephone) : "—")}
              {ligne("E-mail", profil.email ? <Adresse>{profil.email}</Adresse> : "—")}
              {role === "assistant" && ligne("Rattaché(e) à", medecin
                ? [`${medecin.civilite} ${medecin.prenom} ${medecin.nom}`, medecin.specialite].filter(Boolean).join(" · ") : "—")}
            </dl>
          )}
        </Carte>
      </div>
    </AssistantShell>
  );
}
