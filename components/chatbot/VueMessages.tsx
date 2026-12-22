"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import Icone from "@/components/site/Icone";
import { sansFinIncomplete } from "@/lib/chatbot/markdown";
import ChampMessage from "./ChampMessage";
import PieceMessage from "./PieceMessage";
import TexteRiche from "./TexteRiche";
import type { ConfigChatbot } from "./types";
import type { EtatConversation } from "./use-conversation";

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
  const zone = useRef<HTMLDivElement>(null);
  const { messages, brouillon, enCours, televerse, recherche, erreur, statut } = fil;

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
              médical. Vos fichiers et messages vocaux sont lus par notre équipe, pas par l’IA. N’écrivez pas d’informations de santé que vous ne souhaitez pas partager. Échanges
              conservés un mois.{" "}
              <Link href="/protection-donnees" onClick={onLien} prefetch={false}>
                En savoir plus
              </Link>
            </p>
            <div className="chat-amorces">
              {AMORCES.map((a) => (
                <button key={a} type="button" disabled={enCours} onClick={() => void fil.envoyer(a)}>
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
            {m.piece && <PieceMessage piece={m.piece} url={m.piece.url ?? `/api/chat/fichier?rang=${m.rang}`} />}
            {m.role === "visiteur" ? (
              m.contenu && <p className="brut">{m.contenu}</p>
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
            <span className={recherche || televerse ? "" : "sr-only"}>
              {televerse ? "Envoi du fichier…" : recherche ? "Recherche en cours…" : "L’assistant écrit"}
            </span>
          </div>
        )}
        {erreur && (
          <p className="chat-erreur" role="alert">
            {erreur}
          </p>
        )}
      </div>

      <ChampMessage visible={visible} enCours={enCours} onEnvoyer={fil.envoyer} />
    </>
  );
}
