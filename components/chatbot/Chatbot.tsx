"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Icone from "@/components/site/Icone";
import { chatbotVisible } from "@/lib/chatbot/visibilite";
import type { ConfigChatbot } from "./types";
import { CLE_ATTENTE } from "./use-conversation";
import "./chatbot.css";

/*
 * La bulle, montée une fois dans le layout racine.
 *
 * Elle ne doit JAMAIS peser sur la page : rien n'est demandé avant que le
 * navigateur soit au repos, le panneau n'est téléchargé qu'à l'ouverture, et
 * une configuration illisible (panne, chatbot éteint) ne rend rien du tout.
 */
const PanneauChatbot = dynamic(() => import("./PanneauChatbot"), { ssr: false });

export default function Chatbot() {
  const chemin = usePathname();
  const visible = chatbotVisible(chemin ?? "/");
  const [config, setConfig] = useState<ConfigChatbot | null>(null);
  const [monte, setMonte] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [nonLus, setNonLus] = useState(0);
  const bulle = useRef<HTMLButtonElement>(null);
  const demandee = useRef(false);

  useEffect(() => {
    if (!visible || demandee.current) return;
    const charger = async () => {
      demandee.current = true;
      const rep = await fetch("/api/chat/config").catch(() => null);
      const c = rep?.ok ? ((await rep.json().catch(() => null)) as ConfigChatbot | null) : null;
      if (!c?.actif) return;
      setConfig(c);
      // Un conseiller a peut-être répondu depuis : on monte le panneau fermé,
      // il relève le fil et allume la pastille.
      try {
        if (localStorage.getItem(CLE_ATTENTE)) setMonte(true);
      } catch {
        // stockage refusé : pas de pastille, rien d'autre
      }
    };
    if ("requestIdleCallback" in window) {
      const r = window.requestIdleCallback(() => void charger(), { timeout: 4000 });
      return () => window.cancelIdleCallback(r);
    }
    const t = setTimeout(() => void charger(), 1500);
    return () => clearTimeout(t);
  }, [visible]);

  const fermer = useCallback(() => setOuvert(false), []);
  // Après le rendu : sur téléphone, la bulle est masquée tant que c'est ouvert.
  const etaitOuvert = useRef(false);
  useEffect(() => {
    if (etaitOuvert.current && !ouvert) bulle.current?.focus();
    etaitOuvert.current = ouvert;
  }, [ouvert]);

  if (!config || !visible) return null;

  const { couleur, position } = config.apparence;
  const style =
    couleur && /^#[0-9a-f]{6}$/i.test(couleur)
      ? ({ "--chat-couleur": couleur } as React.CSSProperties)
      : undefined;

  return (
    <div className={`chat-hote${position === "gauche" ? " a-gauche" : ""}`} style={style}>
      {/* Assombrit la page sur téléphone ; la croix et Échap ferment aussi. */}
      {ouvert && <div className="chat-fond" aria-hidden onClick={fermer} />}
      {monte && (
        <PanneauChatbot config={config} ouvert={ouvert} onFermer={fermer} onNonLus={setNonLus} />
      )}
      <button
        ref={bulle}
        type="button"
        className={`chat-bulle${ouvert ? " ouverte" : ""}`}
        aria-expanded={ouvert}
        aria-controls={monte ? "chatbot-panneau" : undefined}
        aria-label={
          ouvert ? "Fermer l’assistant" : nonLus ? `Ouvrir l’assistant, ${nonLus} non lu` : "Ouvrir l’assistant"
        }
        onClick={() => {
          setMonte(true);
          setOuvert((o) => !o);
        }}
      >
        <Icone nom={ouvert ? "croix" : "message"} taille={26} />
        {nonLus > 0 && !ouvert && <i className="chat-pastille">{nonLus}</i>}
      </button>
    </div>
  );
}
