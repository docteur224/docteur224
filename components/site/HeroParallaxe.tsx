"use client";

import { useEffect, useRef } from "react";

/**
 * Image de fond du héros « À propos » avec effet de parallaxe.
 *
 * La photo (portrait, bien plus haute que large) est affichée entière via
 * `object-contain` et ancrée à droite : sur un bandeau très large et peu
 * haut (desktop), `object-cover` ne laissait apparaître qu'un gros plan du
 * visage — ici la praticienne entière (tête, blouse, téléphone en main)
 * reste visible, quelle que soit la largeur de l'écran. Les zones que la
 * photo ne couvre pas se fondent dans le fond `bg-[#0e3b50]` posé sur la
 * section parente (même teinte que le départ du voile dégradé).
 *
 * Le conteneur est légèrement surdimensionné (114 % de hauteur) pour
 * ménager une marge de translation verticale au défilement — l'effet de
 * parallaxe — sans jamais découvrir de bord brut : au-delà de la photo,
 * on ne révèle que du fond uni, déjà raccordé.
 *
 * Respecte `prefers-reduced-motion` : si l'utilisateur le demande, aucune
 * translation n'est appliquée et l'image reste fixe.
 */
export default function HeroParallaxe() {
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = ref.current;
    const section = img?.parentElement;
    if (!img || !section) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let raf = 0;
    const appliquer = () => {
      raf = 0;
      const rect = section.getBoundingClientRect();
      // Marge disponible de chaque côté (7 % de la hauteur, à l'image du
      // surdimensionnement de 14 % du conteneur), bornée pour ne jamais
      // dépasser le fond raccordé.
      const marge = rect.height * 0.07;
      const decalage = Math.min(Math.max(-rect.top * 0.1, 0), marge);
      img.style.transform = `translate3d(0, ${decalage}px, 0)`;
    };
    const auDefilement = () => {
      if (!raf) raf = requestAnimationFrame(appliquer);
    };

    appliquer();
    window.addEventListener("scroll", auDefilement, { passive: true });
    window.addEventListener("resize", auDefilement);
    return () => {
      window.removeEventListener("scroll", auDefilement);
      window.removeEventListener("resize", auDefilement);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src="/apropos/hero-soignants.jpg"
      alt="Une médecin souriante, stéthoscope autour du cou, consultant son téléphone"
      className="absolute inset-x-0 top-[-7%] h-[114%] w-full object-contain object-[right_bottom] will-change-transform md:object-[right_center]"
      width={1086}
      height={1448}
      fetchPriority="high"
    />
  );
}
