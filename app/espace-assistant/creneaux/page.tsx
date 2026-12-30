"use client";

import AssistantShell from "@/components/assistant/AssistantShell";
import Creneaux from "@/components/pro/Creneaux";
import { EnTetePage, Message } from "@/components/vitalis/base";
import { useContextePro } from "@/lib/pro";

/* Créneaux et congés du médecin. */
export default function CreneauxAssistant() {
  const { medecin, permissions, role } = useContextePro();
  return (
    <AssistantShell>
      <EnTetePage titre="Créneaux & disponibilités" description="Ouvrez ou fermez les créneaux du médecin, et notez ses absences" />
      {role !== null && (permissions.gererCreneaux ? (
        <Message>
          {medecin ? `${medecin.civilite} ${medecin.prenom.charAt(0)}. ${medecin.nom}` : "Le médecin"} vous a accordé la permission de
          gérer les créneaux. Vos modifications s’enregistrent aussitôt et sont visibles par le médecin.
        </Message>
      ) : (
        <Message ton="attente" titre="Lecture seule">
          La permission « Ouvrir / fermer des créneaux » ne vous a pas été accordée par le médecin : vous consultez les créneaux
          et les absences sans pouvoir les modifier.
        </Message>
      ))}
      <Creneaux />
    </AssistantShell>
  );
}
