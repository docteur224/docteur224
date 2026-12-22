import type { Metadata } from "next";
import Link from "next/link";
import PageContenu, { AppelAction } from "@/components/site/PageContenu";
import FaqInteractive from "@/components/site/FaqInteractive";
import { GROUPES_FAQ } from "@/lib/faq-data";

export const metadata: Metadata = {
  title: "Questions fréquentes | Docteur 224",
  description:
    "Réserver, modifier ou annuler un rendez-vous, prendre rendez-vous pour un proche, déposer un avis, inscrire son cabinet : les réponses aux questions les plus courantes.",
};


/** Balisage schema.org FAQPage — permet aux moteurs d'afficher ces réponses. */
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: GROUPES_FAQ.flatMap((groupe) =>
    groupe.questions.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.r },
    })),
  ),
};

export default function Faq() {
  return (
    <PageContenu
      titre="Questions fréquentes"
      emoji="💬"
      large
      chapeau="Cherchez par mot-clé ou parcourez les rubriques : réserver, modifier, annuler, prendre rendez-vous pour un proche, inscrire son cabinet — l’essentiel est là."
    >
      {/* Données structurées pour le référencement (rich results Google). */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <FaqInteractive groupes={GROUPES_FAQ} />

      <AppelAction
        titre="Votre question n’est pas là ?"
        texte="Le secrétariat du praticien répond aux questions médicales et pratiques ; son numéro figure sur sa fiche."
      >
        <Link
          href="/resultats"
          className="pointer-coarse:py-3 rounded-[11px] bg-teal px-[18px] py-[11px] text-[13.5px] font-bold text-white transition-colors hover:bg-[#2790bc]"
        >
          Trouver un médecin
        </Link>
        <Link
          href="/a-propos"
          className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
        >
          En savoir plus sur Docteur 224
        </Link>
      </AppelAction>
    </PageContenu>
  );
}
