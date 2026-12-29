"use client";

import { useState } from "react";
import { lisible } from "@/components/patient/communs";
import { Attente, Bouton, EtatErreur, EtatVide, Statut } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Ban, Send } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { formatDateCourte } from "@/lib/dates";
import { revoquerTransmission, useTransmissionsMeConcernant, type TransmissionPatient } from "@/lib/transmissions";

/**
 * Ce que les médecins se sont transmis au sujet du patient. La transmission part
 * sans validation préalable ; en contrepartie, le patient voit tout et peut
 * retirer l'accès.
 */
export default function TransmissionsEntreMedecins() {
  const { transmissions, chargement, erreur, recharger } = useTransmissionsMeConcernant();
  const [aRevoquer, setARevoquer] = useState<TransmissionPatient | null>(null);
  const jour = (iso: string) => formatDateCourte(iso.slice(0, 10));

  if (chargement) return [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={96} /></div>);
  if (erreur) return <EtatErreur titre="Les transmissions n’ont pas pu être chargées" reessayer={recharger} />;
  if (transmissions.length === 0) {
    return (
      <EtatVide icone={Send} titre="Aucune transmission entre médecins">
        Quand un de vos médecins adresse votre dossier à un confrère, pour un avis spécialisé par exemple, cela apparaît ici.
        Vous êtes prévenu à chaque fois et vous pouvez retirer l’accès à tout moment.
      </EtatVide>
    );
  }
  return (
    <>
      <ul className="vt-pieces">
        {transmissions.map((t) => {
          const revoquee = t.statut === "revoquee";
          return (
            <li key={t.id}>
              <div className="vt-piece-texte">
                <p className="vt-fort">{t.motif}</p>
                <p>{t.emetteur} a transmis à {t.destinataire}</p>
                <p className="vt-meta">
                  {[
                    jour(t.creeLe), `Concerne : ${t.pourQui}`,
                    t.nbDocuments === 0 ? "aucune pièce jointe" : `${t.nbDocuments} pièce${t.nbDocuments > 1 ? "s jointes" : " jointe"}`,
                  ].join(" · ")}
                </p>
                <div className="vt-rangee">
                  {revoquee ? <Statut ton="neutre" icone={Ban}>Accès retiré{t.revoqueeLe && ` le ${jour(t.revoqueeLe)}`}</Statut>
                    : t.lueLe ? <Statut ton="succes">Consultée le {jour(t.lueLe)}</Statut>
                    : <Statut ton="info">Pas encore consultée</Statut>}
                  {t.urgence === "prioritaire" && !revoquee && <Statut ton="attente">Prioritaire</Statut>}
                </div>
                {t.note && (
                  <details className="vt-details">
                    <summary>Lire le courrier transmis</summary>
                    <p className="vt-texte-libre">{t.note}</p>
                  </details>
                )}
              </div>
              {!revoquee && (
                <div className="vt-rangee">
                  <Bouton
                    className="vt-texte-danger" aria-label={`Retirer l’accès de ${t.destinataire}`} onClick={() => setARevoquer(t)}
                  >
                    Retirer l’accès
                  </Bouton>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {aRevoquer && (
        <Confirmation
          destructif titre={`Retirer l’accès de ${aRevoquer.destinataire} ?`} action="Retirer l’accès"
          onFermer={() => setARevoquer(null)}
          onConfirmer={async () => {
            const res = await revoquerTransmission(aRevoquer.id);
            if (res.erreur) return lisible(res.erreur);
            notifier(`${aRevoquer.destinataire} n’a plus accès à ce dossier.`);
            recharger();
          }}
        >
          {aRevoquer.destinataire} ne pourra plus consulter le dossier transmis par {aRevoquer.emetteur}.
        </Confirmation>
      )}
    </>
  );
}
