import Link from "next/link";
import {
  CentreAideFooter,
  CentreAideHeader,
} from "@/components/site/CentreAideChrome";
import FaqInteractive from "@/components/site/FaqInteractive";
import type { GroupeFaq } from "@/lib/faq-data";

/**
 * Gabarit d'une page de catégorie du centre d'aide
 * (« Je suis patient » / « Je suis professionnel de santé »).
 *
 * Même habillage que l'accueil du centre d'aide, un lien « Retour », un titre,
 * puis les questions de la catégorie — avec recherche et filtres, repris du
 * composant éprouvé de la page /faq. On ne liste que de vraies questions, dont
 * la réponse décrit une fonctionnalité réelle.
 */
export default function CentreAideCategorie({
  titre,
  description,
  groupes,
}: {
  titre: string;
  description: string;
  groupes: GroupeFaq[];
}) {
  return (
    <div className="min-h-screen bg-white">
      <CentreAideHeader />

      <main className="mx-auto max-w-[900px] px-4 py-8 md:px-8 md:py-10">
        <Link
          href="/centre-aide"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-muted transition-colors hover:text-blue"
        >
          <span aria-hidden>←</span> Retour au centre d’aide
        </Link>

        <h1 className="mt-4 text-[26px] font-extrabold leading-tight tracking-[-0.5px] text-ink md:text-[32px]">
          {titre}
        </h1>
        <p className="mt-2 max-w-[640px] text-[14px] leading-relaxed text-muted md:text-[15px]">
          {description}
        </p>

        <div className="mt-7">
          <FaqInteractive groupes={groupes} />
        </div>
      </main>

      <CentreAideFooter />
    </div>
  );
}
