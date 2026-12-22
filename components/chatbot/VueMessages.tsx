"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icone from "@/components/site/Icone";
import { sansFinIncomplete } from "@/lib/chatbot/markdown";
import TexteRiche from "./TexteRiche";
import type { ConfigChatbot } from "./types";
import type { EtatConversation } from "./use-conversation";

const MAX = 2000;

/** Amorces : la page blanche est ce qui fait refermer un chat. */
const AMORCES = [
  "Je cherche un médecin généraliste",
  "Comment annuler mon rendez-vous ?",
  "Réserver pour un proche",
];

export default function VueMessages({
  config,
  fil,
  visible,
  onLien,
}: {
  config: ConfigChatbot;
  fil: EtatConversation;
  visible: boolean;
  onLien: () => void;
}) {
  const [saisie, setSaisie] = useState("");
  const zone = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const { messages, brouillon, enCours, recherche, erreur, statut } = fil;

  // Suivre la conversation. Pendant l'écriture, seulement si l'on est déjà en
  // bas : on n'arrache pas sa lecture à qui remonte dans le fil.
  useEffect(() => {
    const z = zone.current;
    if (z && visible) z.scrollTop = z.scrollHeight;
  }, [messages, visible, erreur]);
  useEffect(() => {
    const z = zone.current;
    if (z && brouillon && z.scrollHeight - z.scrollTop - z.clientHeight < 120) z.scrollTop = z.scrollHeight;
  }, [brouillon]);

  // Pas sur écran tactile : le clavier masquerait la moitié de l'accueil.
  useEffect(() => {
    if (visible && window.matchMedia("(hover: hover) and (pointer: fine)").matches) champ.current?.focus();
  }, [visible]);

  const envoyer = async (texte: string) => {
    if (!texte.trim() || enCours) return;
    setSaisie("");
    if (!(await fil.envoyer(texte))) setSaisie((s) => s || texte);
  };

  const etat =
    statut === "humain"
      ? "Un conseiller vous répond"
      : statut === "attente_humain"
        ? "En attente d’un conseiller"
        : config.enLigne
          ? config.tempsAttente
          : "Équipe absente, l’assistant vous répond";

  return (
    <>
      <div className="chat-etat">
        <b>Posez-moi vos questions</b>
        <span>
          <i className={config.enLigne || statut === "humain" ? "chat-point en-ligne" : "chat-point"} aria-hidden />
          {etat}
        </span>
      </div>

      <div ref={zone} className="chat-fil" role="log" aria-label="Conversation" aria-busy={enCours} tabIndex={0}>
        <div className="chat-msg ia">
          <p>{config.accueil}</p>
        </div>
        {messages.length === 0 && (
          <>
            <p className="chat-avis">
              Vous échangez avec une intelligence artificielle, qui peut se tromper et ne donne pas d’avis
              médical. N’écrivez pas d’informations de santé que vous ne souhaitez pas partager. Échanges
              conservés un mois.{" "}
              <Link href="/protection-donnees" onClick={onLien} prefetch={false}>
                En savoir plus
              </Link>
            </p>
            <div className="chat-amorces">
              {AMORCES.map((a) => (
                <button key={a} type="button" disabled={enCours} onClick={() => void envoyer(a)}>
                  {a}
                </button>
              ))}
            </div>
          </>
        )}

        {messages.map((m) => (
          <div key={m.rang} className={`chat-msg ${m.role}${m.type === "urgence" ? " urgence" : ""}`}>
            {m.role === "humain" && <small>Un conseiller</small>}
            {m.type === "urgence" && (
              <small>
                <Icone nom="alerte" taille={14} /> Urgence
              </small>
            )}
            {m.role === "visiteur" ? (
              <p className="brut">{m.contenu}</p>
            ) : (
              <TexteRiche texte={m.contenu} onLien={onLien} />
            )}
          </div>
        ))}

        {brouillon && (
          <div className="chat-msg ia">
            <TexteRiche texte={sansFinIncomplete(brouillon)} onLien={onLien} />
          </div>
        )}
        {enCours && !brouillon && messages[messages.length - 1]?.role === "visiteur" && (
          <div className="chat-msg ia chat-saisie">
            <span className="chat-points" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span className={recherche ? "" : "sr-only"}>
              {recherche ? "Recherche en cours…" : "L’assistant écrit"}
            </span>
          </div>
        )}
        {erreur && (
          <p className="chat-erreur" role="alert">
            {erreur}
          </p>
        )}
      </div>

      <form
        className="chat-champ"
        onSubmit={(e) => {
          e.preventDefault();
          champ.current?.focus();
          void envoyer(saisie);
        }}
      >
        <textarea
          ref={champ}
          rows={1}
          value={saisie}
          maxLength={MAX}
          placeholder="Entrez votre message…"
          aria-label="Votre message"
          onChange={(e) => setSaisie(e.target.value)}
          onKeyDown={(e) => {
            // `isComposing` : Entrée valide un mot dans certains claviers.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void envoyer(saisie);
            }
          }}
        />
        <button type="submit" disabled={!saisie.trim() || enCours} aria-label="Envoyer">
          <Icone nom="envoyer" taille={20} />
        </button>
      </form>
    </>
  );
}
