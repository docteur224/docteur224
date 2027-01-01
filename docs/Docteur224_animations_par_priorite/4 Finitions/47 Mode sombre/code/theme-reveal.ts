import { flushSync } from "react-dom";

type Transition = { ready: Promise<void>; finished: Promise<void> };
type WithTransition = { startViewTransition?: (update: () => void) => Transition };

/**
 * Change le thème en étendant la nouvelle couleur depuis le point (x, y).
 * apply = la fonction qui change déjà le thème sur le site.
 */
export function revealTheme(x: number, y: number, apply: () => void) {
  const doc = document as unknown as WithTransition;
  const root = document.documentElement;

  // Ancien navigateur ou animations réduites : changement immédiat
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    apply();
    return;
  }

  root.classList.add("theme-reveal");
  const t = doc.startViewTransition(() => flushSync(apply));

  t.ready
    .then(() => {
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 450, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" },
      );
    })
    .catch(() => {});
  t.finished.finally(() => root.classList.remove("theme-reveal")).catch(() => {});
}
