"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import { Bouton, Carte, Message } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Hospital } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { repondreInvitation, useInvitationsRecues } from "@/lib/etablissement";
import { relireContextePro } from "@/lib/pro";

/**
 * Invitations de rattachement en attente d'une réponse du médecin. Rien à
 * répondre, rien à montrer. Un médecin n'a qu'un établissement à la fois.
 */
export default function InvitationsRecues({ rattachement: montre }: {
  /** Dit aussi l'établissement actuel : s'il y en a un, ou même quand il n'y en a pas. */
  rattachement?: "s’il existe" | "toujours";
}) {
  const { invitations, rattachement, chargement, erreur, recharger } = useInvitationsRecues();
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState<string | null>(null);
  const [aRefuser, setARefuser] = useState<{ id: string; nom: string } | null>(null);
  const enAttente = invitations.filter((i) => i.statut === "envoyee");

  if (chargement) return null;
  if (erreur) {
    return (
      <Message ton="danger" action={<Bouton petit onClick={recharger}>Réessayer</Bouton>}>
        Les invitations d’établissement n’ont pas pu être chargées.
      </Message>
    );
  }
  const dire = montre === "toujours" || (montre && rattachement);
  if (enAttente.length === 0 && !dire) return null;

  async function accepter(id: string, nom: string) {
    setEnCours(id);
    const res = await repondreInvitation(id, true).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(null);
    if (res.erreur) return notifier(lisible(res.erreur), "erreur");
    notifier(`Vous êtes désormais rattaché à ${nom}.`);
    recharger();
    relireContextePro();
  }

  return (
    <Carte
      titre={enAttente.length > 1 ? `${enAttente.length} invitations d’établissement`
        : enAttente.length ? "Invitation d’un établissement" : "Établissement de rattachement"}
      corps={false}
      description={enAttente.length === 0 ? undefined : rattachement
        ? `Vous êtes rattaché à ${rattachement.nom}. Un médecin ne peut être rattaché qu’à un seul établissement : quittez le vôtre avant d’accepter une autre invitation.`
        : "Aucun rattachement ne se fait sans votre accord."}
    >
      {dire && (
        <div className="vt-ligne">
          <Hospital />
          <div className="vt-ligne-texte">
            <p className="vt-fort">{rattachement ? rattachement.nom : "Aucun : vous exercez en cabinet indépendant"}</p>
            {rattachement && (
              <p className="vt-meta">
                {rattachement.type && `${rattachement.type}. `}Pour en partir, demandez à l’établissement de vous retirer depuis son
                onglet « Médecins » : un rattachement se défait des deux côtés.
              </p>
            )}
          </div>
        </div>
      )}
      <div className="vt-lignes vt-lignes-sans-avatar">{enAttente.map((i) => (
        <div key={i.id} className="vt-ligne">
          <Hospital />
          <div className="vt-ligne-texte">
            <p className="vt-fort">{i.etablissementNom}</p>
            <p className="vt-meta">{i.etablissementType} · reçue le {i.envoyeeLe}</p>
          </div>
          <div className="vt-ligne-suite">
            <Bouton disabled={rattachement !== null} enCours={enCours === i.id} onClick={() => verrou(() => accepter(i.id, i.etablissementNom))}>
              Accepter
            </Bouton>
            <Bouton className="vt-texte-danger" disabled={enCours !== null} onClick={() => setARefuser({ id: i.id, nom: i.etablissementNom })}>
              Refuser
            </Bouton>
          </div>
        </div>
      ))}</div>
      {aRefuser && (
        <Confirmation
          titre={`Refuser l’invitation de ${aRefuser.nom} ?`} action="Refuser l’invitation" destructif
          onConfirmer={async () => {
            const res = await repondreInvitation(aRefuser.id, false);
            if (res.erreur) return lisible(res.erreur);
            notifier(`Invitation de ${aRefuser.nom} refusée.`);
            recharger();
          }}
          onFermer={() => setARefuser(null)}
        >
          Vous ne serez pas rattaché à cet établissement.
        </Confirmation>
      )}
    </Carte>
  );
}
