import type { Metadata } from "next";
import CentreAideCategorie from "@/components/site/CentreAideCategorie";
import { groupesPourAudience } from "@/lib/faq-data";

export const metadata: Metadata = {
  title: "Je suis professionnel de santé — Centre d’aide | Docteur 224",
  description:
    "Professionnels de santé : créer votre compte, faire valider votre fiche, confier votre agenda à un(e) assistant(e), rejoindre un établissement, répondre aux avis.",
};

export default function CentreAideProfessionnel() {
  return (
    <CentreAideCategorie
      titre="Je suis professionnel de santé"
      description="Créer votre compte professionnel, faire vérifier votre fiche, confier votre agenda à votre secrétariat, rejoindre un établissement, répondre aux avis et messages : les réponses sont ici."
      groupes={groupesPourAudience("pro")}
    />
  );
}
