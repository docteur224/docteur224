import type { Metadata } from "next";
import CentreAideCategorie from "@/components/site/CentreAideCategorie";
import { groupesPourAudience } from "@/lib/faq-data";

export const metadata: Metadata = {
  title: "Je suis patient — Centre d’aide | Docteur 224",
  description:
    "Patients : prendre, modifier ou annuler un rendez-vous, ajouter un proche, laisser un avis, contacter un médecin et gérer votre compte.",
};

export default function CentreAidePatient() {
  return (
    <CentreAideCategorie
      titre="Je suis patient"
      description="Réserver, modifier ou annuler un rendez-vous, prendre rendez-vous pour un proche, laisser un avis, écrire à un médecin et gérer votre compte : les réponses sont ici."
      groupes={groupesPourAudience("patient")}
    />
  );
}
