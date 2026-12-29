"use client";

import { Suspense } from "react";
import SuiviAbsence from "@/components/assistant/SuiviAbsence";
import MedecinShell from "@/components/medecin/MedecinShell";
import { Attente, Carte } from "@/components/vitalis/base";

/* `useSearchParams` exige une frontière Suspense en rendu statique. */
export default function PageSuiviAbsenceMedecin() {
  return (
    <MedecinShell refondu>
      <Suspense fallback={<Carte><Attente hauteur={240} /></Carte>}>
        <SuiviAbsence lienFiche={(cle) => `/espace-medecin/patients/${encodeURIComponent(cle)}`} />
      </Suspense>
    </MedecinShell>
  );
}
