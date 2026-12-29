import type { Metadata } from "next";
import CadreAssistant from "@/components/assistant/CadreAssistant";

export const metadata: Metadata = {
  title: "Espace assistant(e) | Docteur 224",
};

export default function LayoutAssistant({ children }: { children: React.ReactNode }) {
  return <CadreAssistant>{children}</CadreAssistant>;
}
