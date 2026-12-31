"use client";

import { useRef } from "react";
import { notifier } from "@/components/vitalis/notifications";
import { requeteAdmin } from "@/lib/requete-admin";
import { SONS_ATTENDUS, type VoixAdmin } from "@/lib/salle-attente/tv/voix";

export const ROUTE = "/api/admin/voix";
export const TOTAL = SONS_ATTENDUS.length;

/** Une seule écoute à la fois. */
export function useEcoute() {
  const lecteur = useRef<HTMLAudioElement | null>(null);
  return (adresse: string) => {
    lecteur.current?.pause();
    lecteur.current = new Audio(adresse);
    lecteur.current.play().catch(() => notifier("Ce son ne peut pas être lu.", "erreur"));
  };
}

export const envoyerSon = (voix: string, son: string, fichier: File) => {
  const f = new FormData();
  f.set("voix", voix);
  f.set("son", son);
  f.set("fichier", fichier);
  return requeteAdmin(`${ROUTE}/sons`, "POST", f);
};

/** Un choix de fichiers ouvert par un bouton ; le même fichier peut être repris deux fois. */
export function choisirFichiers(plusieurs: boolean, suite: (fichiers: File[]) => void) {
  const champ = document.createElement("input");
  champ.type = "file";
  champ.accept = ".mp3,audio/mpeg";
  champ.multiple = plusieurs;
  champ.onchange = () => suite([...(champ.files ?? [])]);
  champ.click();
}

export const essais = (v: VoixAdmin) => v.sons.filter((s) => s.essai).length;
