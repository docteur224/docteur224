import type { Metadata } from "next";
import CadreVitalis from "@/components/vitalis/cadre";

export const metadata: Metadata = {
  title: "Espace assistant(e) | Docteur 224",
};

export default function LayoutAssistant({ children }: { children: React.ReactNode }) {
  return <CadreVitalis>{children}</CadreVitalis>;
}
