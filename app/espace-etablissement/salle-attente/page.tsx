"use client";

import { FicheAbsente } from "@/components/etablissement/communs";
import EtablissementShell from "@/components/etablissement/EtablissementShell";
import Reglages from "@/components/salle-attente/Reglages";
import { EnTetePage } from "@/components/vitalis/base";
import { useEtablissementConnecte } from "@/lib/etablissement";

/** Le gestionnaire règle la salle ; il ne voit aucun patient. */
export default function SalleAttenteEtablissement() {
  const { etablissement, chargement, erreur, recharger } = useEtablissementConnecte();
  if (!chargement && !etablissement) return <FicheAbsente erreur={erreur} recharger={recharger} />;
  return (
    <EtablissementShell>
      <EnTetePage titre="Salle d’attente" description="Arrivées, appels et file du jour, gérés par les assistant(e)s et les médecins" />
      <Reglages etablissement={etablissement?.id} />
    </EtablissementShell>
  );
}
