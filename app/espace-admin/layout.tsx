import type { Metadata } from "next";
import CadreVitalis from "@/components/vitalis/cadre";

export const metadata: Metadata = {
  title: "Espace administrateur | Docteur 224",
};

export default function LayoutAdmin({ children }: { children: React.ReactNode }) {
  return <CadreVitalis>{children}</CadreVitalis>;
}
