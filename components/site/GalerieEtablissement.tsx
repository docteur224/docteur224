"use client";

import { useCallback, useEffect, useState } from "react";

/*
 * Galerie photos d'un établissement, sur sa fiche publique.
 *
 * Vignettes de taille maîtrisée (grille recadrée) : la photo n'écrase plus la
 * page comme quand on l'affichait pleine largeur. Au clic, une lightbox montre
 * la photo EN ENTIER (object-contain), avec navigation précédent/suivant au
 * clavier comme à la souris.
 *
 * Composant client (état d'ouverture + clavier) ; la liste des photos est
 * calculée côté serveur et passée en props.
 */

export interface PhotoEtab {
  id: string;
  url: string;
  legende: string;
}

export default function GalerieEtablissement({
  photos,
  nom,
}: {
  photos: PhotoEtab[];
  nom: string;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const ouverte = index !== null;

  const fermer = useCallback(() => setIndex(null), []);
  const precedente = useCallback(
    () => setIndex((i) => (i === null ? i : (i - 1 + photos.length) % photos.length)),
    [photos.length]
  );
  const suivante = useCallback(
    () => setIndex((i) => (i === null ? i : (i + 1) % photos.length)),
    [photos.length]
  );

  // Verrou de défilement + raccourcis clavier tant que la lightbox est ouverte.
  useEffect(() => {
    if (!ouverte) return;
    document.body.style.overflow = "hidden";
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
      else if (e.key === "ArrowLeft") precedente();
      else if (e.key === "ArrowRight") suivante();
    };
    document.addEventListener("keydown", surTouche);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", surTouche);
    };
  }, [ouverte, fermer, precedente, suivante]);

  if (photos.length === 0) return null;

  const active = index !== null ? photos[index] : null;

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setIndex(i)}
            className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-bg"
            aria-label={`Agrandir la photo ${i + 1} de ${nom}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.url}
              alt={p.legende || `Photo de ${nom}`}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
            />
            <span className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/10" />
            {p.legende && (
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/45 px-2 py-1 text-left text-[11px] font-semibold text-white">
                {p.legende}
              </span>
            )}
          </button>
        ))}
      </div>

      {active && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Photo de ${nom}`}
          onClick={fermer}
        >
          <button
            type="button"
            onClick={fermer}
            aria-label="Fermer"
            className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-xl text-white transition-colors hover:bg-white/25"
          >
            ✕
          </button>

          {photos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Photo précédente"
                onClick={(e) => {
                  e.stopPropagation();
                  precedente();
                }}
                className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white transition-colors hover:bg-white/25"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Photo suivante"
                onClick={(e) => {
                  e.stopPropagation();
                  suivante();
                }}
                className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white transition-colors hover:bg-white/25"
              >
                ›
              </button>
            </>
          )}

          <figure className="max-h-full max-w-[1000px]" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={active.url}
              alt={active.legende || `Photo de ${nom}`}
              className="mx-auto max-h-[82vh] w-auto max-w-full rounded-lg object-contain"
            />
            <figcaption className="mt-3 text-center text-[12.5px] text-white/85">
              {active.legende ? `${active.legende} · ` : ""}
              {(index ?? 0) + 1} / {photos.length}
            </figcaption>
          </figure>
        </div>
      )}
    </>
  );
}
