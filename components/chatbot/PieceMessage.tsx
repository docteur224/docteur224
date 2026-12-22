"use client";

import { useRef, useState } from "react";
import Icone from "@/components/site/Icone";
import { formaterDuree, type PieceJointe } from "@/lib/chatbot/pieces";

/** Une pièce dans le fil. Sert au widget comme à la console de l'équipe. */
export default function PieceMessage({ piece, url }: { piece: PieceJointe; url: string }) {
  if (piece.genre === "vocal") return <LecteurVocal url={url} duree={piece.duree} />;
  if (piece.genre === "image") {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="chat-image" aria-label={`Ouvrir l’image ${piece.nom}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- fichier privé, hors optimiseur */}
        <img src={url} alt="" loading="lazy" />
      </a>
    );
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="chat-fichier">
      <Icone nom="document" taille={20} />
      <span>{piece.nom}</span>
    </a>
  );
}

/*
 * Lecteur maison : celui du navigateur affiche une durée fausse, car les
 * enregistrements de MediaRecorder ne portent pas la leur.
 */
export function LecteurVocal({ url, duree }: { url: string; duree: number | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [joue, setJoue] = useState(false);
  const [position, setPosition] = useState(0);
  const [panne, setPanne] = useState(false);
  const total = duree ?? 0;

  const basculer = () => {
    const a = audio.current;
    if (!a) return;
    if (joue) return a.pause();
    setPanne(false);
    a.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) setPanne(true);
    });
  };
  return (
    <span className="chat-vocal">
      <button type="button" onClick={basculer} aria-label={joue ? "Mettre en pause" : "Écouter le message vocal"}>
        <Icone nom={joue ? "pause" : "lecture"} taille={18} />
      </button>
      <span className="chat-piste" aria-hidden>
        <i style={{ width: `${total ? Math.min(100, (position / total) * 100) : 0}%` }} />
      </span>
      <small>{panne ? "Lecture impossible" : formaterDuree(joue || position ? position : total)}</small>
      <audio
        ref={audio}
        src={url}
        preload="none"
        onPlay={() => setJoue(true)}
        onPause={() => setJoue(false)}
        onEnded={() => {
          setJoue(false);
          setPosition(0);
        }}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
      />
    </span>
  );
}
