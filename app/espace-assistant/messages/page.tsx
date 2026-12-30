"use client";

import AssistantShell from "@/components/assistant/AssistantShell";
import Messagerie from "@/components/pro/Messagerie";
import { EnTetePage } from "@/components/vitalis/base";

export default function MessagesAssistant() {
  return (
    <AssistantShell>
      <EnTetePage titre="Messages" description="Conversations de votre médecin avec ses patients" />
      <Messagerie
        chemin="/espace-assistant/messages"
        vide="Quand un patient écrira au médecin, la conversation apparaîtra ici."
      />
    </AssistantShell>
  );
}
