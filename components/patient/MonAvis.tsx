"use client";

import { useState } from "react";
import { Etoiles, FenetreAvis } from "@/components/patient/Avis";
import { lisible } from "@/components/patient/communs";
import { Bouton, Carte, EtatErreur, Message } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Pencil, Star, Trash2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { supprimerMonAvis, useMonAvis, type AvisMedecin } from "@/lib/avis";
import { MOIS_LONGS } from "@/lib/dates";
import type { RendezVousPatient } from "@/lib/patient";

const dateLisible = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MOIS_LONGS[d.getMonth()]} ${d.getFullYear()}`;
};

/**
 * L'avis sur une consultation. Proposé pour une consultation honorée du
 * titulaire, jamais pour celle d'un proche : la base la refuserait
 * (`peut_noter_rdv`). Un avis déjà donné reste visible quoi qu'il arrive.
 */
export default function MonAvis({ rdv }: { rdv: RendezVousPatient }) {
  const { avis, chargement, erreur, recharger } = useMonAvis(rdv.id);
  const [saisie, setSaisie] = useState(false);
  const notable = rdv.statut === "honore" && !rdv.procheId;

  if (chargement || (!avis && !notable)) return null;

  return (
    <Carte
      titre={avis ? "Mon avis" : "Donner mon avis"} corps={!erreur}
      description={avis ? `Publié le ${dateLisible(avis.creeLe)}` : undefined}
    >
      {erreur ? (
        <EtatErreur titre="Votre avis n’a pas pu être chargé" reessayer={recharger} />
      ) : !avis ? (
        <div className="vt-pile">
          <p>
            Votre retour aide {rdv.medecinNom} à améliorer son service et guide les autres patients. Il sera publié avec votre
            prénom et l’initiale de votre nom.
          </p>
          <div className="vt-rangee"><Bouton icone={Star} onClick={() => setSaisie(true)}>Donner mon avis</Bouton></div>
        </div>
      ) : <AvisDepose avis={avis} medecinId={rdv.medecinId} medecinNom={rdv.medecinNom} apres={recharger} />}
      {saisie && (
        <FenetreAvis
          consultation={{ rendezVousId: rdv.id, medecinId: rdv.medecinId, medecinNom: rdv.medecinNom }}
          onFermer={() => setSaisie(false)} apres={recharger}
        />
      )}
    </Carte>
  );
}

/** Un avis déjà donné : sa note, sa réponse, et de quoi le corriger ou le retirer. */
export function AvisDepose({ avis, medecinId, medecinNom, apres }: {
  avis: AvisMedecin;
  medecinId: string;
  medecinNom: string;
  apres: () => void;
}) {
  const [fenetre, setFenetre] = useState<"saisie" | "retrait" | null>(null);
  return (
    <>
      <div className="vt-pile">
        <div>
          <Etoiles note={avis.note} />
          {avis.commentaire && <p className="vt-texte-libre">{avis.commentaire}</p>}
        </div>
        {avis.statut !== "publie" && (
          <Message ton="attente">
            {avis.statut === "rejete" ? "Cet avis a été masqué par la modération." : "Cet avis est en cours de vérification."}
          </Message>
        )}
        {avis.reponseMedecin && (
          <div className="vt-reponse">
            <p className="vt-fort">Réponse de {medecinNom}</p>
            <p className="vt-texte-libre">{avis.reponseMedecin}</p>
          </div>
        )}
        <div className="vt-rangee">
          <Bouton icone={Pencil} aria-label={`Modifier mon avis sur ${medecinNom}`} onClick={() => setFenetre("saisie")}>Modifier</Bouton>
          <Bouton
            icone={Trash2} className="vt-texte-danger" aria-label={`Retirer mon avis sur ${medecinNom}`}
            onClick={() => setFenetre("retrait")}
          >
            Retirer
          </Bouton>
        </div>
      </div>
      {fenetre === "saisie" && (
        <FenetreAvis
          consultation={{ rendezVousId: avis.rendezVousId, medecinId, medecinNom }} avis={avis}
          onFermer={() => setFenetre(null)} apres={apres}
        />
      )}
      {fenetre === "retrait" && (
        <Confirmation
          destructif titre={`Retirer votre avis sur ${medecinNom} ?`} action="Retirer mon avis"
          onFermer={() => setFenetre(null)}
          onConfirmer={async () => {
            const res = await supprimerMonAvis(avis.id);
            if (res.erreur) return lisible(res.erreur);
            notifier("Avis retiré.");
            apres();
          }}
        >
          Il disparaît de la fiche du médecin, avec sa réponse. Vous pourrez en donner un nouveau.
        </Confirmation>
      )}
    </>
  );
}
