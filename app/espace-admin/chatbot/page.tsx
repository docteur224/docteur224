"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Activation from "@/components/admin/chatbot/Activation";
import Apparence from "@/components/admin/chatbot/Apparence";
import BaseConnaissances from "@/components/admin/chatbot/BaseConnaissances";
import { Charge, useLecture, type LectureReglages } from "@/components/admin/chatbot/communs";
import ConfigurationIA from "@/components/admin/chatbot/ConfigurationIA";
import Conversations from "@/components/admin/chatbot/Conversations";
import ReglesEscalade from "@/components/admin/chatbot/ReglesEscalade";
import Statistiques from "@/components/admin/chatbot/Statistiques";
import AdminShell from "@/components/admin/AdminShell";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";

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

  // Sur téléphone la rangée défile : l'onglet ouvert doit y être visible.
  const rangee = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = rangee.current;
    const actif = r?.querySelector<HTMLElement>("[aria-current]");
    if (r && actif) r.scrollLeft = actif.offsetLeft - r.offsetLeft - (r.clientWidth - actif.offsetWidth) / 2;
  }, [onglet]);

  const aller = useCallback((cle: string, conversation?: string | null) => {
    const q = new URLSearchParams();
    if (cle !== "conversations") q.set("onglet", cle);
    if (conversation) q.set("conversation", conversation);
    window.history.pushState(null, "", `/espace-admin/chatbot${q.size ? `?${q}` : ""}`);
  }, []);

  return (
    <>
      <div ref={rangee} className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1.5" role="group" aria-label="Sections du chatbot">
        {ONGLETS.map((o) => (
          <button
            key={o.cle}
            type="button"
            aria-current={onglet === o.cle ? "page" : undefined}
            onClick={() => aller(o.cle)}
            className={`min-h-[40px] flex-none whitespace-nowrap rounded-[10px] px-[14px] text-[13px] font-bold transition-colors ${
              onglet === o.cle ? "bg-teal text-white" : "border border-line bg-white text-muted hover:bg-bg"
            }`}
          >
            {o.libelle}
            {o.cle === "conversations" && attente > 0 && (
              <span className="ml-1.5 rounded-full bg-red px-1.5 text-[11px] text-white" title="À lire">{attente}</span>
            )}
          </button>
        ))}
      </div>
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
    </>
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
    <AdminShell permission="chatbot">
      <div className="md:hidden">
        <EnTeteMobile retour="/espace-admin/plus" titre="Chatbot" />
      </div>
      <div className="mb-4 hidden md:block">
        <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">Chatbot</h2>
        <small className="text-[13px] text-muted">L’assistant du site : conversations, connaissances et réglages</small>
      </div>
      <div className="p-4 md:p-0">
        <Suspense>
          <Console />
        </Suspense>
      </div>
    </AdminShell>
  );
}
