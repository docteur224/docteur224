"use client";

import { useEffect, useRef, type ReactNode } from "react";
import s from "@/components/site/PullToRefresh.module.css";

const READY = 64; // distance à tirer, en pixels

/*
 * Tirer pour actualiser (geste mobile). Le stéthoscope se dessine au fil du
 * tirage ; une fois complet, on relâche et il bat comme un cœur pendant que
 * les nouvelles données arrivent — seule la liste est mise à jour, la page
 * n'est pas rechargée.
 *
 * Purement tactile : sans écran tactile rien ne se déclenche (le repère reste
 * à opacité 0). On n'agit que lorsque la page est tout en haut (scrollY 0),
 * donc jamais au milieu d'une liste. `prefers-reduced-motion` coupe les
 * transitions et le battement.
 */
type Props = { onRefresh: () => Promise<void>; children: ReactNode };

export default function PullToRefresh({ onRefresh, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  });

  useEffect(() => {
    const el = box.current!;
    const content = list.current!;
    let start: { x: number; y: number } | null = null;
    let pulling = false;
    let busy = false;
    let pull = 0;

    const set = (v: number) => {
      pull = v;
      content.style.transform = v ? `translateY(${v}px)` : "";
      el.style.setProperty("--p", String(Math.min(1, v / READY)));
    };

    const down = (e: TouchEvent) => {
      if (busy || scrollY > 0 || e.touches.length > 1) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const move = (e: TouchEvent) => {
      if (!start || busy) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!pulling) {
        // Vers le haut ou de côté : on laisse faire la page.
        if (dy < 0 || Math.abs(dx) > Math.abs(dy)) {
          start = null;
          return;
        }
        if (dy < 8) return;
        pulling = true;
        el.classList.add(s.pulling);
      }
      if (e.cancelable) e.preventDefault();
      set(Math.min(110, Math.max(0, (dy - 8) * 0.5))); // résiste sous le doigt
    };
    const up = async () => {
      start = null;
      if (!pulling) return;
      pulling = false;
      el.classList.remove(s.pulling);
      if (pull < READY) return set(0);
      busy = true;
      set(READY - 6);
      el.classList.add(s.busy);
      try {
        await refresh.current();
      } catch {
        /* la page affiche déjà ses erreurs */
      }
      el.classList.remove(s.busy);
      busy = false;
      set(0);
    };

    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", up);
    // Coupe l'actualisation du navigateur, qui rechargerait toute la page.
    const root = document.documentElement;
    const old = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "contain";
    return () => {
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", up);
      root.style.overscrollBehaviorY = old;
    };
  }, []);

  return (
    <div ref={box} className={s.box}>
      <div className={s.mark} aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path pathLength={1} d="M5 3H3.500v6a5.500 5.500 0 0 0 11 0V3H13" />
          <path pathLength={1} d="M9 14.500a6 6 0 0 0 11.500 1.500v-3.500" />
          <circle pathLength={1} cx="20.500" cy="10.500" r="2" />
        </svg>
      </div>
      <div ref={list} className={s.list}>
        {children}
      </div>
    </div>
  );
}
