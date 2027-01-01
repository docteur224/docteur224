"use client";

import { Children, useEffect, useRef, type ReactNode } from "react";
import s from "./SnapCarousel.module.css";

type Props = { label: string; children: ReactNode };

export default function SnapCarousel({ label, children }: Props) {
  const cards = Children.toArray(children);
  const track = useRef<HTMLUListElement>(null);
  const dots = useRef<HTMLDivElement>(null);

  // Le défilement reste celui du téléphone : on ne fait que suivre sa position
  useEffect(() => {
    const ul = track.current!;
    const bar = dots.current!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;

    const draw = () => {
      raf = 0;
      const middle = ul.scrollLeft + ul.clientWidth / 2;
      let best = 0;
      let near = Infinity;
      Array.from(ul.children as HTMLCollectionOf<HTMLElement>).forEach((li, i) => {
        // 0 = au centre, 1 = une carte plus loin
        const away = Math.min(1, Math.abs(li.offsetLeft + li.offsetWidth / 2 - middle) / li.offsetWidth);
        if (away < near) { near = away; best = i; }
        if (!still) (li.firstElementChild as HTMLElement).style.transform = `scale(${1 - 0.07 * away})`;
        (bar.children[i] as HTMLElement).style.setProperty("--on", String(1 - away));
      });
      Array.from(bar.children).forEach((d, i) => d.setAttribute("aria-current", String(i === best)));
    };
    const ask = () => { raf ||= requestAnimationFrame(draw); };

    draw();
    ul.addEventListener("scroll", ask, { passive: true });
    const ro = new ResizeObserver(ask);
    ro.observe(ul);
    return () => { cancelAnimationFrame(raf); ul.removeEventListener("scroll", ask); ro.disconnect(); };
  }, [cards.length]);

  function go(i: number) {
    const ul = track.current!;
    const li = ul.children[i] as HTMLElement;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ul.scrollTo({ left: li.offsetLeft + li.offsetWidth / 2 - ul.clientWidth / 2, behavior: still ? "auto" : "smooth" });
  }

  return (
    <div role="group" aria-label={label}>
      <ul ref={track} className={s.track} tabIndex={0} aria-label={label}>
        {cards.map((card, i) => <li key={i}><div className={s.card}>{card}</div></li>)}
      </ul>
      <div ref={dots} className={s.dots}>
        {cards.map((_, i) => <button key={i} type="button" aria-label={`Carte ${i + 1} sur ${cards.length}`} onClick={() => go(i)} />)}
      </div>
    </div>
  );
}
