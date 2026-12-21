"use client";

import Link from "next/link";

export type TuileAcces = { href: string; icone: string; label: string };

/**
 * Carte « Accès rapide » : une grille de raccourcis vers les écrans les plus
 * courants d'un espace, reprise de l'espace patient. Deux colonnes sur
 * téléphone, quatre à partir de `sm`. Chaque espace fournit ses propres tuiles.
 */
export default function AccesRapide({
  tuiles,
  className = "",
}: {
  tuiles: TuileAcces[];
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-line bg-white p-5 ${className}`}>
      <h3 className="mb-[14px] text-[15px] font-extrabold">Accès rapide</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tuiles.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="flex flex-col items-center gap-[10px] rounded-2xl border-[1.5px] border-line bg-white p-4 text-center transition-colors hover:bg-bg"
          >
            <span
              className="grid h-12 w-12 place-items-center rounded-[13px] bg-teal-soft text-xl"
              aria-hidden
            >
              {t.icone}
            </span>
            <b className="text-[12.5px] font-extrabold leading-tight text-blue">{t.label}</b>
          </Link>
        ))}
      </div>
    </div>
  );
}
