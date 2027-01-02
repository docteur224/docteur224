import type { MouseEvent as ReactMouseEvent } from "react";
import { flushSync } from "react-dom";

/*
 * Bascule clair/sombre révélée par un cercle qui s'étend depuis le bouton
 * (anim 47), via l'API View Transitions. Le navigateur photographie l'ancien
 * écran et révèle le nouveau par-dessus dans un rond grandissant — le site
 * reste léger, aucune page n'est re-rendue côté transition.
 *
 * Plan B : ancien navigateur (pas de startViewTransition) ou
 * prefers-reduced-motion → le thème change d'un coup, sans animation.
 */

type Transition = { ready: Promise<void>; finished: Promise<void> };
type WithTransition = { startViewTransition?: (update: () => void) => Transition };

/**
 * Change le thème en étendant la nouvelle couleur depuis le point (x, y).
 * `apply` est la fonction qui change déjà le thème sur le site.
 */
export function revealTheme(x: number, y: number, apply: () => void) {
  const doc = document as unknown as WithTransition;
  const root = document.documentElement;

  if (
    !doc.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    apply();
    return;
  }

  root.classList.add("theme-reveal");
  const t = doc.startViewTransition(() => flushSync(apply));

  t.ready
    .then(() => {
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${r}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 450,
          easing: "ease-in-out",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {});
  t.finished.finally(() => root.classList.remove("theme-reveal")).catch(() => {});
}

/**
 * À brancher directement sur un onClick : extrait le point du clic, et se rabat
 * sur le centre du bouton lors d'une activation au clavier (clientX/Y à 0).
 */
export function revealThemeDepuis(e: ReactMouseEvent, apply: () => void) {
  let x = e.clientX;
  let y = e.clientY;
  if (!x && !y) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  revealTheme(x, y, apply);
}
