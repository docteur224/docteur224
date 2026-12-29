import type { Metadata } from "next";
import CadreVitalis from "@/components/vitalis/cadre";

export const metadata: Metadata = {
  title: "Espace patient | Docteur 224",
};

export default function LayoutPatient({ children }: { children: React.ReactNode }) {
  return <CadreVitalis confort>{children}</CadreVitalis>;
}
