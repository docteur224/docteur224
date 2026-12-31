"use client";

import AssistantShell from "@/components/assistant/AssistantShell";
import EcranSalle from "@/components/salle-attente/EcranSalle";

export default function SalleAttenteAssistant() {
  return (
    <AssistantShell>
      <EcranSalle vide="Elle s’ouvre dans les réglages de l’établissement, ou du médecin s’il est indépendant. Il faut aussi la permission « Voir l’agenda »." />
    </AssistantShell>
  );
}
