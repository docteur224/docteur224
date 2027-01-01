"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import s from "./MapReveal.module.css";

type Props = {
  open: boolean;
  /** La carte : chargée seulement à l'ouverture */
  map: ReactNode;
  /** La liste des médecins */
  children: ReactNode;
  height?: number;
};

export default function MapReveal({ open, map, children, height = 300 }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  // La place est faite d'un coup, puis la liste glisse : rien n'est recalculé à chaque image
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    list.current?.animate(
      [{ transform: `translateY(${open ? -height : height}px)` }, { transform: "none" }],
      { duration: 380, easing: "cubic-bezier(.2, .8, .2, 1)" },
    );
  }, [open, height]);

  // La carte est retirée une fois recouverte
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setMounted(false), 380);
    return () => clearTimeout(t);
  }, [open]);

  return (
    <div className={s.wrap}>
      {mounted && <div className={s.map} style={{ height: height - 14 }}>{map}</div>}
      <div ref={list} className={s.list} style={{ marginTop: open ? height : 0 }}>{children}</div>
    </div>
  );
}
