"use client";

import Link from "next/link";

/**
 * Carte de bascule inscription ↔ connexion : une tuile cliquable (fond teal
 * doux) portant une question, l'action en teal gras, et une illustration à
 * droite. Partagée par la page de connexion et les pages d'inscription, pour
 * que les deux portes se répondent avec la même maquette.
 */
export default function CartePromo({
  question,
  action,
  href,
  illustration = "/illustrations/creer-compte.jpg",
  className = "",
}: {
  question: string;
  action: string;
  href: string;
  /** Illustration à droite ; une seule pour l'instant, partagée. */
  illustration?: string;
  /** Marges / largeur posées par l'appelant selon la mise en page. */
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 overflow-hidden rounded-2xl bg-teal-soft p-4 text-left no-underline ${className}`}
    >
      <span className="flex-1">
        <span className="block text-[13px] text-ink">{question}</span>
        <span className="mt-0.5 block text-[16px] font-extrabold text-teal">{action}</span>
      </span>
      {/* Forme organique (blob) plutôt qu'un carré arrondi : rayons de bordure
          asymétriques, avec object-cover pour rogner les bords blancs de
          l'illustration. */}
      <img
        src={illustration}
        alt=""
        aria-hidden
        className="h-[96px] w-[96px] flex-none object-cover"
        style={{ borderRadius: "60% 40% 30% 70% / 60% 30% 70% 40%" }}
      />
    </Link>
  );
}
