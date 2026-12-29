"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import CharteLocale from "@/components/site/CharteLocale";
import SuivreCharte from "@/components/site/SuivreCharte";
import CadreVitalis from "@/components/vitalis/cadre";

/*
 * PROVISOIRE, le temps de la conversion de l'espace : `.vt` recolore à moitié
 * les pages qui n'y sont pas encore passées. À la dernière page convertie,
 * supprimer ce fichier et AncienShell, et poser CadreVitalis dans layout.tsx.
 */
const CONVERTIES = new Set(["/espace-assistant", "/espace-assistant/rendez-vous"]);

export default function CadreAssistant({ children }: { children: ReactNode }) {
  if (CONVERTIES.has(usePathname())) return <CadreVitalis>{children}</CadreVitalis>;
  return (
    <>
      <CharteLocale />
      <SuivreCharte />
      {children}
    </>
  );
}
