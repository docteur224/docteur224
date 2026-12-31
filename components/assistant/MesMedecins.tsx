"use client";

import { useState } from "react";
import { Bouton, Carte, Statut } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Stethoscope } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { aLeDroit, repondreAuMedecin } from "@/lib/medecins-confies";
import { CATALOGUE_ASSISTANT } from "@/lib/permissions-assistant";
import { useMesMedecins, type MedecinConfie } from "@/lib/salle-attente/donnees";

/** Les médecins en plus du principal : invitations à traiter, permissions accordées. Rien à montrer sans eux. */
export default function MesMedecins() {
  const { tous, relire } = useMesMedecins();
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState<string | null>(null);
  const [aRefuser, setARefuser] = useState<MedecinConfie | null>(null);
  const invitations = tous.filter((m) => m.statut === "invite");
  const autres = tous.filter((m) => m.statut === "accepte" && !m.principal);

  const accepter = (m: MedecinConfie) => verrou(async () => {
    setEnCours(m.id);
    const r = await repondreAuMedecin(m.id, true);
    setEnCours(null);
    if (r.erreur !== undefined) return notifier(r.erreur, "erreur");
    notifier(`Vous assistez maintenant ${m.nom}.`);
    relire();
  });
  const accordees = (m: MedecinConfie) =>
    CATALOGUE_ASSISTANT.filter((p) => aLeDroit(m, p.cle)).map((p) => p.titre).join(", ") || "Aucune permission";

  return (
    <>
      {invitations.length > 0 && (
        <Carte titre={invitations.length > 1 ? "Invitations de médecins" : "Invitation d’un médecin"} corps={false} description="Vous gardez votre compte et votre médecin actuel.">
          <div className="vt-lignes vt-lignes-sans-avatar">
            {invitations.map((m) => (
              <div key={m.id} className="vt-ligne">
                <Stethoscope />
                <div className="vt-ligne-texte">
                  <p className="vt-fort">{m.nom}</p>
                  <p className="vt-meta">Vous propose de rejoindre son équipe. {accordees(m)}.</p>
                </div>
                <div className="vt-ligne-suite">
                  <Bouton niveau="principal" enCours={enCours === m.id} onClick={() => accepter(m)}>Accepter</Bouton>
                  <Bouton className="vt-texte-danger" onClick={() => setARefuser(m)}>Refuser</Bouton>
                </div>
              </div>
            ))}
          </div>
        </Carte>
      )}
      {autres.length > 0 && (
        <Carte titre="Mes autres médecins" corps={false} description="Chacun décide de ce qu’il vous confie.">
          <div className="vt-lignes vt-lignes-sans-avatar">
            {autres.map((m) => (
              <div key={m.id} className="vt-ligne">
                <Stethoscope />
                <div className="vt-ligne-texte">
                  <p className="vt-fort">{m.nom}</p>
                  <p className="vt-meta">{accordees(m)}</p>
                </div>
                {m.salle && <Statut ton="info">Salle d’attente ouverte</Statut>}
              </div>
            ))}
          </div>
        </Carte>
      )}
      {aRefuser && (
        <Confirmation
          titre={`Refuser l’invitation de ${aRefuser.nom} ?`} action="Refuser l’invitation" destructif onFermer={() => setARefuser(null)}
          onConfirmer={async () => {
            const r = await repondreAuMedecin(aRefuser.id, false);
            if (r.erreur !== undefined) return r.erreur;
            notifier("Invitation refusée.");
            relire();
          }}
        >
          Vous n’aurez pas accès à son agenda. Il pourra vous inviter de nouveau.
        </Confirmation>
      )}
    </>
  );
}
