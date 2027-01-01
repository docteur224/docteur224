"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import s from "@/components/site/GalerieEtablissement.module.css";

/*
 * Galerie photos d'un établissement, sur sa fiche publique.
 *
 * Vignettes de taille maîtrisée (grille recadrée) : la photo n'écrase plus la
 * page comme quand on l'affichait pleine largeur. Au clic, une lightbox montre
 * la photo EN ENTIER (object-contain), avec navigation précédent/suivant au
 * clavier comme à la souris.
 *
 * Deux gestes y sont ajoutés (animation « photos en plein écran ») :
 *  - à l'ouverture, la photo GRANDIT sur place depuis sa vignette (morphose
 *    transform + clip-path, jamais recadrée) ;
 *  - on peut la JETER vers le bas : elle suit le doigt, le fond s'éclaircit,
 *    au-delà d'un seuil elle se referme vers sa vignette, sinon elle rebondit
 *    au centre.
 * Tout cela est désactivé sous prefers-reduced-motion.
 *
 * Composant client (état d'ouverture + clavier + gestes) ; la liste des photos
 * est calculée côté serveur et passée en props.
 */

export interface PhotoEtab {
  id: string;
  url: string;
  legende: string;
}

const calme = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Images clés pour passer de la vignette (recadrée) à la photo entière. */
function etapes(vignette: DOMRect, entiere: DOMRect): Keyframe[] {
  const k = Math.max(vignette.width / entiere.width, vignette.height / entiere.height);
  const x = vignette.left + vignette.width / 2 - (entiere.left + entiere.width / 2);
  const y = vignette.top + vignette.height / 2 - (entiere.top + entiere.height / 2);
  const cx = Math.max(0, (entiere.width - vignette.width / k) / 2);
  const cy = Math.max(0, (entiere.height - vignette.height / k) / 2);
  return [
    {
      transform: `translate(${x}px, ${y}px) scale(${k})`,
      clipPath: `inset(${cy}px ${cx}px round ${14 / k}px)`,
    },
    { transform: "none", clipPath: "inset(0px 0px round 0px)" },
  ];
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

  const vignettes = useRef<(HTMLButtonElement | null)[]>([]);
  const overlay = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const ouvre = useRef(false);
  const glisse = useRef<number | null>(null);
  const ferme = useRef(false);

  const precedente = useCallback(
    () => setIndex((i) => (i === null ? i : (i - 1 + photos.length) % photos.length)),
    [photos.length]
  );
  const suivante = useCallback(
    () => setIndex((i) => (i === null ? i : (i + 1) % photos.length)),
    [photos.length]
  );

  /* Fermeture animée : la photo rétrécit vers sa vignette pendant que le fond
     s'éclaircit ; puis on rend la main à React. Un double-appel est ignoré. */
  const fermer = useCallback(async () => {
    if (index === null || ferme.current) return setIndex(null);
    const img = image.current;
    const vign = vignettes.current[index];
    const ov = overlay.current;
    if (img && vign && ov && !calme()) {
      ferme.current = true;
      const depuis = getComputedStyle(img).transform;
      img.style.transform = "";
      const [petit] = etapes(vign.getBoundingClientRect(), img.getBoundingClientRect());
      ov.classList.add(s.leaving);
      ov.style.setProperty("--dim", "0");
      try {
        await img.animate(
          [{ transform: depuis, clipPath: "inset(0px 0px round 0px)" }, petit],
          { duration: 280, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" }
        ).finished;
      } catch {
        /* animation interrompue : on ferme quand même */
      }
      ferme.current = false;
    }
    setIndex(null);
    if (index !== null) vignettes.current[index]?.focus({ preventScroll: true });
  }, [index]);

  // Zoom d'ouverture : quand on vient de cliquer une vignette.
  useLayoutEffect(() => {
    if (index === null || !ouvre.current) return;
    ouvre.current = false;
    const img = image.current;
    if (!img) return;
    const jouer = () => {
      const vign = vignettes.current[index];
      if (vign && !calme()) {
        img.animate(etapes(vign.getBoundingClientRect(), img.getBoundingClientRect()), {
          duration: 360,
          easing: "cubic-bezier(.2, .85, .25, 1)",
        });
      }
    };
    if (img.complete) jouer();
    else img.addEventListener("load", jouer, { once: true });
  }, [index]);

  // Verrou de défilement + raccourcis clavier tant que la lightbox est ouverte.
  useEffect(() => {
    if (!ouverte) return;
    document.body.style.overflow = "hidden";
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") void fermer();
      else if (e.key === "ArrowLeft") precedente();
      else if (e.key === "ArrowRight") suivante();
    };
    document.addEventListener("keydown", surTouche);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", surTouche);
    };
  }, [ouverte, fermer, precedente, suivante]);

  // Glisser-vers-le-bas pour fermer.
  function debut(e: PointerEvent<HTMLImageElement>) {
    if (calme()) return;
    glisse.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capteur non disponible : le glissé marche quand même */
    }
  }
  function deplace(e: PointerEvent<HTMLImageElement>) {
    if (glisse.current === null) return;
    const y = Math.max(0, e.clientY - glisse.current);
    e.currentTarget.style.transform = `translateY(${y}px) scale(${1 - Math.min(0.25, y / 1400)})`;
    overlay.current?.style.setProperty("--dim", String(1 - Math.min(0.8, y / 420)));
  }
  function fin(e: PointerEvent<HTMLImageElement>) {
    if (glisse.current === null) return;
    const y = e.clientY - glisse.current;
    glisse.current = null;
    if (y > 90) return void fermer();
    const img = e.currentTarget;
    const depuis = getComputedStyle(img).transform;
    img.style.transform = "";
    overlay.current?.style.removeProperty("--dim");
    if (!calme())
      img.animate([{ transform: depuis }, { transform: "none" }], {
        duration: 260,
        easing: "cubic-bezier(.3, 1.3, .4, 1)",
      });
  }

  if (photos.length === 0) return null;

  const active = index !== null ? photos[index] : null;

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {photos.map((p, i) => (
          <button
            key={p.id}
            ref={(el) => {
              vignettes.current[i] = el;
            }}
            type="button"
            onClick={() => {
              ouvre.current = true;
              setIndex(i);
            }}
            className="group relative aspect-[4/3] cursor-zoom-in overflow-hidden rounded-xl border border-line bg-bg"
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
          ref={overlay}
          className={`fixed inset-0 z-[60] flex items-center justify-center p-4 backdrop-blur-sm ${s.ov}`}
          role="dialog"
          aria-modal="true"
          aria-label={`Photo de ${nom}`}
          onClick={() => void fermer()}
        >
          <button
            type="button"
            onClick={() => void fermer()}
            aria-label="Fermer"
            className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-xl text-white transition-colors hover:bg-white/25"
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
                className="absolute left-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white transition-colors hover:bg-white/25"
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
                className="absolute right-3 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white transition-colors hover:bg-white/25"
              >
                ›
              </button>
            </>
          )}

          <figure className="max-h-full max-w-[1000px]" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={image}
              src={active.url}
              alt={active.legende || `Photo de ${nom}`}
              draggable={false}
              onPointerDown={debut}
              onPointerMove={deplace}
              onPointerUp={fin}
              onPointerCancel={fin}
              className="mx-auto max-h-[82vh] w-auto max-w-full touch-none select-none rounded-lg object-contain"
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
