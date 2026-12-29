"use client";

import MedecinShell from "@/components/medecin/MedecinShell";
import Messagerie from "@/components/pro/Messagerie";
import { EnTetePage } from "@/components/vitalis/base";
import { useContextePro } from "@/lib/pro";

export default function MessagesMedecin() {
  const { role } = useContextePro();
  return (
    <MedecinShell refondu>
      <EnTetePage titre="Messages" description={role === "assistant" ? "Conversations de votre médecin" : "Échanges avec vos patients"} />
      <Messagerie
        chemin="/espace-medecin/messages"
        vide="Quand un patient vous écrira, sa conversation apparaîtra ici."
      />
    </MedecinShell>
  );
}
