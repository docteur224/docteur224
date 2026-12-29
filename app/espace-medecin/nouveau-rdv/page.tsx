"use client";

import { Suspense } from "react";
import MedecinShell from "@/components/medecin/MedecinShell";
import FormulaireRdv from "@/components/pro/FormulaireRdv";
import { Attente, Carte } from "@/components/vitalis/base";

/** Réserver au nom d'un patient. L'agenda et la fiche patient préremplissent l'adresse. */
export default function NouveauRendezVousMedecin() {
  return (
    <MedecinShell refondu>
      <Suspense fallback={<Carte><Attente hauteur={240} /></Carte>}>
        <FormulaireRdv
          agenda="/espace-medecin/agenda" fichePatient={(cle) => `/espace-medecin/patients/${cle}`} reservePar="le cabinet"
        />
      </Suspense>
    </MedecinShell>
  );
}
