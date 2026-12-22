"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DUREE_MAX_VOCAL } from "@/lib/chatbot/pieces";
import type { PieceLocale } from "./pieces-client";

/** L'AAC d'abord : c'est le seul format que lisent tous les téléphones. */
const FORMATS = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

/**
 * Message vocal. Le micro n'est ouvert que pendant l'enregistrement, et
 * toujours relâché : fin, abandon, panneau refermé ou page quittée.
 */
export function useEnregistreur(onPret: (p: PieceLocale) => void, onErreur: (texte: string) => void) {
  const [etat, setEtat] = useState<"repos" | "demande" | "enregistre">("repos");
  const [secondes, setSecondes] = useState(0);
  const enregistreur = useRef<MediaRecorder | null>(null);
  const garder = useRef(true);
  // Change à chaque abandon : une autorisation accordée trop tard est ignorée.
  const essai = useRef(0);

  const demarrer = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return onErreur("Votre navigateur ne permet pas d’enregistrer un message vocal.");
    }
    const n = ++essai.current;
    setEtat("demande");
    let micro: MediaStream;
    try {
      micro = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      if (n !== essai.current) return;
      setEtat("repos");
      const refuse = e instanceof DOMException && e.name === "NotAllowedError";
      return onErreur(
        refuse
          ? "Le micro est bloqué. Autorisez-le dans les réglages de votre navigateur, puis réessayez."
          : "Aucun micro disponible."
      );
    }
    const relacher = () => micro.getTracks().forEach((t) => t.stop());
    if (n !== essai.current) return relacher();
    try {
      const format = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
      const r = new MediaRecorder(micro, { mimeType: format, audioBitsPerSecond: 32_000 });
      const morceaux: Blob[] = [];
      const debut = performance.now();
      const duree = () => Math.min(DUREE_MAX_VOCAL, (performance.now() - debut) / 1000);
      const minuteur = setInterval(() => {
        setSecondes(duree());
        if (duree() >= DUREE_MAX_VOCAL && r.state !== "inactive") r.stop();
      }, 250);
      r.ondataavailable = (e) => {
        if (e.data.size) morceaux.push(e.data);
      };
      r.onstop = () => {
        const total = duree();
        clearInterval(minuteur);
        relacher();
        enregistreur.current = null;
        setEtat("repos");
        if (!garder.current) return;
        const fichier = new Blob(morceaux, { type: r.mimeType });
        if (total < 1 || !fichier.size) return onErreur("Message trop court. Parlez au moins une seconde.");
        onPret({
          genre: "vocal",
          nom: "Message vocal",
          duree: Math.round(total),
          fichier,
          url: URL.createObjectURL(fichier),
        });
      };
      garder.current = true;
      enregistreur.current = r;
      r.start();
      setSecondes(0);
      setEtat("enregistre");
    } catch {
      relacher();
      setEtat("repos");
      onErreur("L’enregistrement n’a pas pu démarrer.");
    }
  }, [onPret, onErreur]);

  const terminer = useCallback((conserver: boolean) => {
    essai.current++;
    garder.current = conserver;
    if (enregistreur.current && enregistreur.current.state !== "inactive") enregistreur.current.stop();
    else setEtat("repos");
  }, []);

  useEffect(() => () => terminer(false), [terminer]);

  return { etat, secondes, demarrer, terminer };
}
