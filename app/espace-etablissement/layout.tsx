import type { Metadata } from "next";
import CadreVitalis from "@/components/vitalis/cadre";

export const metadata: Metadata = {
  title: "Espace établissement | Docteur 224",
};

export default function LayoutEtablissement({ children }: { children: React.ReactNode }) {
  return <CadreVitalis>{children}</CadreVitalis>;
}
