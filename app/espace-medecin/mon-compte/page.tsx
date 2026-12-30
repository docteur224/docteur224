"use client";

import MonCompteVitalis from "@/components/compte/MonCompteVitalis";
import InvitationsRecues from "@/components/medecin/InvitationsRecues";
import MedecinShell from "@/components/medecin/MedecinShell";

/** « Mon compte ». La notification « Invitation reçue » mène ici (migration 0055). */
export default function MonCompteMedecin() {
  return (
    <MedecinShell refondu>
      <MonCompteVitalis avant={<InvitationsRecues rattachement="s’il existe" />} />
    </MedecinShell>
  );
}
