"use client";

import { Suspense } from "react";
import AssistantShell from "@/components/assistant/AssistantShell";
import SuiviAbsence from "@/components/assistant/SuiviAbsence";
import { Attente, Carte } from "@/components/vitalis/base";

/* `useSearchParams` exige une frontière Suspense en rendu statique. */
export default function PageSuiviAbsenceAssistant() {
  return (
    <AssistantShell>
      <Suspense fallback={<Carte><Attente hauteur={240} /></Carte>}><SuiviAbsence /></Suspense>
    </AssistantShell>
  );
}
