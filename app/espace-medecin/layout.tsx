import type { Metadata } from "next";
import CadreVitalis from "@/components/vitalis/cadre";

export const metadata: Metadata = {
  title: "Espace médecin | Docteur 224",
};

export default function LayoutMedecin({ children }: { children: React.ReactNode }) {
  return <CadreVitalis>{children}</CadreVitalis>;
}
