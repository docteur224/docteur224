"use client";

import { useState } from "react";
import MedecinShell from "@/components/medecin/MedecinShell";
import EcranSalle from "@/components/salle-attente/EcranSalle";
import Reglages from "@/components/salle-attente/Reglages";
import { Attente, Bouton, Carte, EnTetePage } from "@/components/vitalis/base";
import { ArrowLeft, Settings } from "@/components/vitalis/icones";
import { useContextePro } from "@/lib/pro";
import { useMesMedecins } from "@/lib/salle-attente/donnees";

/** La file du médecin, avec ou sans assistante, et les réglages de sa salle. */
export default function SalleAttenteMedecin() {
  const { medecinId } = useContextePro();
  const { acceptes, chargement } = useMesMedecins();
  const [reglages, setReglages] = useState(false);
  const active = acceptes.some((m) => m.salle);
  // Pas encore ouverte : on y vient pour la régler, et on y reste une fois ouverte.
  if (!chargement && !active && !reglages) setReglages(true);

  return (
    <MedecinShell reserveAuMedecin>
      {chargement ? (
        <><EnTetePage titre="Salle d’attente" /><Carte><Attente hauteur={160} /></Carte></>
      ) : active && !reglages ? (
        <EcranSalle
          parLePraticien vide="Ouvrez-la dans les réglages."
          actions={<Bouton icone={Settings} onClick={() => setReglages(true)}>Réglages</Bouton>}
        />
      ) : (
        <>
          <EnTetePage titre="Salle d’attente" description="Arrivées, appels et file du jour, avec ou sans assistant(e)">
            {active && <Bouton icone={ArrowLeft} onClick={() => setReglages(false)}>Voir la file du jour</Bouton>}
          </EnTetePage>
          <Reglages etablissement={null} moi={medecinId} />
        </>
      )}
    </MedecinShell>
  );
}
