"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import Activation from "@/components/admin/chatbot/Activation";
import Apparence from "@/components/admin/chatbot/Apparence";
import BaseConnaissances from "@/components/admin/chatbot/BaseConnaissances";
import { Charge, useLecture, type LectureReglages } from "@/components/admin/chatbot/communs";
import ConfigurationIA from "@/components/admin/chatbot/ConfigurationIA";
import Conversations from "@/components/admin/chatbot/Conversations";
import ReglesEscalade from "@/components/admin/chatbot/ReglesEscalade";
import Statistiques from "@/components/admin/chatbot/Statistiques";
import { EnTetePage } from "@/components/vitalis/base";
import { Onglets } from "@/components/vitalis/champs";

/*
 * Console de l'assistant. L'onglet et la conversation ouverte vivent dans
 * l'adresse : la cloche et l'e-mail d'alerte mènent droit au bon fil.
 */
const ONGLETS = [
  { cle: "conversations", libelle: "Conversations" },
  { cle: "articles", libelle: "Base de connaissances" },
  { cle: "ia", libelle: "Configuration IA" },
  { cle: "escalade", libelle: "Règles d’escalade" },
  { cle: "statistiques", libelle: "Statistiques" },
  { cle: "apparence", libelle: "Apparence" },
  { cle: "activation", libelle: "Activer / Désactiver" },
];
const AVEC_REGLAGES = { ia: ConfigurationIA, escalade: ReglesEscalade, apparence: Apparence, activation: Activation };

function Console() {
  const params = useSearchParams();
  const demande = params.get("onglet");
  const onglet = ONGLETS.some((o) => o.cle === demande) ? demande! : "conversations";
  const [attente, setAttente] = useState(0);

  const aller = useCallback((cle: string, conversation?: string | null) => {
    const q = new URLSearchParams();
    if (cle !== "conversations") q.set("onglet", cle);
    if (conversation) q.set("conversation", conversation);
    window.history.pushState(null, "", `/espace-admin/chatbot${q.size ? `?${q}` : ""}`);
  }, []);

  return (
    <div className="vt-pile">
      <Onglets
        libelle="Sections du chatbot" valeur={onglet} onChange={aller} idPanneau="panneau-chatbot"
        onglets={ONGLETS.map((o) => (o.cle === "conversations" && attente > 0 ? { ...o, nombre: attente } : o))}
      />
      <div id="panneau-chatbot" role="tabpanel" aria-label={ONGLETS.find((o) => o.cle === onglet)!.libelle}>
        {onglet === "conversations" ? (
          <Conversations
            choisie={params.get("conversation")}
            onChoisir={(id) => aller("conversations", id)}
            onAttente={setAttente}
          />
        ) : onglet === "articles" ? (
          <BaseConnaissances />
        ) : onglet === "statistiques" ? (
          <Statistiques onOuvrir={(id) => aller("conversations", id)} />
        ) : (
          <OngletReglages key={onglet} onglet={onglet as keyof typeof AVEC_REGLAGES} />
        )}
      </div>
    </div>
  );
}

/** Les réglages sont relus à l'ouverture de chaque onglet qui les modifie. */
function OngletReglages({ onglet }: { onglet: keyof typeof AVEC_REGLAGES }) {
  const lecture = useLecture<LectureReglages>("reglages");
  const Contenu = AVEC_REGLAGES[onglet];
  return <Charge lecture={lecture}>{(d) => <Contenu {...d} onEnregistre={lecture.recharger} />}</Charge>;
}

export default function ChatbotAdmin() {
  return (
    <AdminShell permission="chatbot" refondu>
      <EnTetePage titre="Chatbot" description="L’assistant du site : conversations, connaissances et réglages." />
      <Suspense>
        <Console />
      </Suspense>
    </AdminShell>
  );
}
