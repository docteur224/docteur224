"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import s from "./ExpandableRow.module.css";

type Props = {
  title: string;
  /** Chaque enfant direct est un <li key={…}> */
  children: ReactNode;
};

export default function ExpandableRow({ title, children }: Props) {
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const before = useRef<{ height: number; rects: DOMRect[] } | null>(null);

  function toggle() {
    const ul = list.current;
    if (ul) {
      before.current = {
        height: ul.offsetHeight,
        rects: Array.from(ul.children, (el) => el.getBoundingClientRect()),
      };
    }
    setOpen(!open);
  }

  // Chaque carte part de son ancienne place et glisse vers la nouvelle
  useLayoutEffect(() => {
    const ul = list.current;
    const old = before.current;
    before.current = null;
    if (!ul || !old) return;
    if (!open) ul.scrollLeft = 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const time = { duration: 380, easing: "cubic-bezier(.2, .8, .2, 1)" };
    ul.animate([{ height: `${old.height}px` }, { height: `${ul.offsetHeight}px` }], time);
    Array.from(ul.children).forEach((el, i) => {
      const a = old.rects[i];
      const b = el.getBoundingClientRect();
      if (!a) return;
      el.animate(
        [
          { transformOrigin: "0 0", transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` },
          { transformOrigin: "0 0", transform: "none" },
        ],
        time,
      );
    });
  }, [open]);

  return (
    <section>
      <div className={s.head}>
        <h2>{title}</h2>
        <button type="button" onClick={toggle} aria-expanded={open}>
          {open ? "Réduire" : "Voir tout"}
          <span className={open ? `${s.arrow} ${s.up}` : s.arrow} aria-hidden="true">›</span>
        </button>
      </div>
      <ul ref={list} className={open ? `${s.list} ${s.open}` : s.list}>{children}</ul>
    </section>
  );
}
