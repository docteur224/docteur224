"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Confirmation } from "@/components/vitalis/fenetres";

/**
 * Prévient avant qu'un lien, un rechargement ou une fermeture d'onglet
 * n'emporte une saisie faite dans la page. Dans une fenêtre, `modifiee` de
 * <Fenetre> joue ce rôle. Le bouton « précédent » du navigateur n'est pas couvert.
 */
export default function GardeSaisie({ active, titre, action, children }: {
  active: boolean;
  titre: string;
  /** Bouton qui abandonne la saisie. */
  action: string;
  /** Ce qui sera perdu. */
  children: ReactNode;
}) {
  const router = useRouter();
  const [cible, setCible] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let appel = 0;
    const auClic = (e: MouseEvent) => {
      const lien = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
      // « tel: » ouvre le téléphone sans quitter la page, mais déclenche quand même beforeunload.
      if (lien && /^(tel|mailto):$/.test(lien.protocol)) appel = Date.now();
      if (!lien || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (lien.target === "_blank" || lien.hasAttribute("download") || lien.origin !== location.origin) return;
      // Avant Next, qui changerait de page sans demander.
      e.preventDefault();
      e.stopPropagation();
      setCible(lien.pathname + lien.search + lien.hash);
    };
    const auDepart = (e: BeforeUnloadEvent) => {
      if (Date.now() - appel > 1000) e.preventDefault();
    };
    document.addEventListener("click", auClic, true);
    window.addEventListener("beforeunload", auDepart);
    return () => {
      document.removeEventListener("click", auClic, true);
      window.removeEventListener("beforeunload", auDepart);
    };
  }, [active]);

  if (!cible) return null;
  return (
    <Confirmation
      destructif titre={titre} action={action} annuler="Continuer à écrire"
      onFermer={() => setCible(null)} onConfirmer={() => router.push(cible)}
    >
      {children}
    </Confirmation>
  );
}
