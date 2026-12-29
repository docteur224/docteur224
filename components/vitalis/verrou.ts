"use client";

import { useRef } from "react";

/**
 * Laisse passer un envoi à la fois. Un second appui dans le même instant
 * précède le rendu qui aurait bloqué le bouton : l'état seul ne suffit pas.
 */
export function useVerrou() {
  const occupe = useRef(false);
  return async (envoi: () => Promise<void>) => {
    if (occupe.current) return;
    occupe.current = true;
    try {
      await envoi();
    } finally {
      occupe.current = false;
    }
  };
}
