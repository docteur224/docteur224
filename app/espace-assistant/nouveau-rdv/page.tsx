"use client";

import { Suspense } from "react";
import AssistantShell from "@/components/assistant/AssistantShell";
import FormulaireRdv from "@/components/pro/FormulaireRdv";
import { Attente, BoutonLien, Carte, EnTetePage, EtatVide } from "@/components/vitalis/base";
import { ArrowLeft, Lock } from "@/components/vitalis/icones";
import { useContextePro } from "@/lib/pro";

/** Sans la permission « Créer un rendez-vous », la page est fermée et la base refuse. */
export default function NouveauRendezVousAssistant() {
  const { permissions, role } = useContextePro();
  return (
    <AssistantShell>
      {role === null ? (
        <Carte><Attente hauteur={240} /></Carte>
      ) : permissions.creerRdv ? (
        <Suspense fallback={<Carte><Attente hauteur={240} /></Carte>}>
          <FormulaireRdv agenda="/espace-assistant/rendez-vous" reservePar="l’assistant(e)" />
        </Suspense>
      ) : (
        <>
          <EnTetePage titre="Nouveau rendez-vous" />
          <Carte corps={false}>
            <EtatVide
              icone={Lock} titre="Permission non accordée"
              action={<BoutonLien icone={ArrowLeft} href="/espace-assistant">Retour au tableau de bord</BoutonLien>}
            >
              Le médecin ne vous a pas accordé la permission « Créer un rendez-vous pour un patient ».
            </EtatVide>
          </Carte>
        </>
      )}
    </AssistantShell>
  );
}
