"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";

type Props = {
  /** Même identifiant sur la carte et sur la fiche, ex. l'id du médecin */
  id: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
};

// Dernière position connue de chaque photo, gardée entre deux pages
const seen = new Map<string, { rect: DOMRect; at: number }>();

export default function SharedPhoto({ id, children, className, style }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const born = performance.now();

    // On attend que Next.js ait replacé le défilement avant de mesurer
    const raf = requestAnimationFrame(() => {
      const from = seen.get(id);
      seen.delete(id);
      if (!from || performance.now() - from.at > 2000) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const to = el.getBoundingClientRect();
      if (!to.width) return;
      const dx = from.rect.left - to.left;
      const dy = from.rect.top - to.top;
      const k = from.rect.width / to.width;
      el.animate(
        [
          { transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${k})` },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: 400, easing: "cubic-bezier(.3, 1.15, .4, 1)" },
      );
    });

    // En quittant la page, on retient où était la photo
    return () => {
      cancelAnimationFrame(raf);
      const now = performance.now();
      if (now - born < 100) return; // double montage de React en développement
      const rect = el.getBoundingClientRect();
      if (rect.width) seen.set(id, { rect, at: now });
    };
  }, [id]);

  return (
    <div ref={ref} className={className} style={{ position: "relative", zIndex: 1, ...style }}>
      {children}
    </div>
  );
}
