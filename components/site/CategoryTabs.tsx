"use client";

import { useLayoutEffect, useRef } from "react";
import s from "./CategoryTabs.module.css";

/*
 * Sélecteur de catégories en pastilles (anim 46). La pastille bleue prend la
 * place et la largeur du bouton choisi, et la rangée recentre ce bouton. Sert
 * de sélecteur compact sur petit écran (la barre latérale garde la liste sur
 * ordinateur).
 */
type Props = {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
};

export default function CategoryTabs({ label, options, value, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!on || !pill.current) return;
      pill.current.style.width = `${on.offsetWidth}px`;
      pill.current.style.transform = `translateX(${on.offsetLeft}px)`;
    };
    place();
    const on = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on) {
      const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({
        left: on.offsetLeft + on.offsetWidth / 2 - el.clientWidth / 2,
        behavior: reduit ? "auto" : "smooth",
      });
    }
    // Police chargée, écran tourné… on replace.
    const ro = new ResizeObserver(place);
    for (const b of Array.from(el.children)) if (b !== pill.current) ro.observe(b);
    return () => ro.disconnect();
  }, [value, options]);

  return (
    <div ref={box} role="group" aria-label={label} className={s.box}>
      <i ref={pill} aria-hidden="true" />
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}
