import type { Metadata } from "next";
import CadreVitalis from "@/components/vitalis/cadre";

export const metadata: Metadata = {
  title: "Mes rendez-vous | Docteur 224",
};

/** Page de l'espace patient restée à la racine : même cadre que /patient. */
export default function LayoutMesRendezVous({ children }: { children: React.ReactNode }) {
  return <CadreVitalis confort>{children}</CadreVitalis>;
}
