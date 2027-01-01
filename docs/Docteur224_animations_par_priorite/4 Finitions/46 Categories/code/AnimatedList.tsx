"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Chaque enfant direct est un <li key={id} data-id={id}>.
 * Quand l'ordre change, chaque carte glisse de son ancienne place à la nouvelle.
 */
export default function AnimatedList({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const before = useRef(new Map<string, { x: number; y: number }>());

  useLayoutEffect(() => {
    const ul = ref.current;
    if (!ul) return;
    const first = before.current.size === 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = new Map<string, { x: number; y: number }>();

    for (const el of Array.from(ul.children) as HTMLElement[]) {
      const id = el.dataset.id;
      if (!id) continue;
      const to = { x: el.offsetLeft, y: el.offsetTop };
      now.set(id, to);
      if (first || still) continue;
      const from = before.current.get(id);
      if (!from) {
        el.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
      } else if (from.x !== to.x || from.y !== to.y) {
        el.animate(
          [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` }, { transform: "none" }],
          { duration: 380, easing: "cubic-bezier(.2, .8, .2, 1)" },
        );
      }
    }
    before.current = now;
  });

  return <ul ref={ref} className={className} style={{ listStyle: "none", margin: 0, padding: 0 }}>{children}</ul>;
}
