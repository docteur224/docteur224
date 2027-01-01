"use client";

import { useEffect, useRef, useState } from "react";
import s from "./VerifiedBadge.module.css";

export default function VerifiedBadge({ label = "Vérifié" }: { label?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);

  // Se dessine une fois, quand le badge arrive à l'écran
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      setSeen(true);
      io.disconnect();
    }, { threshold: 1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span ref={ref} className={seen ? `${s.badge} ${s.seen}` : s.badge}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path className={s.seal} d="m12 1.800 2.900 2.300 3.700-.300.900 3.600 3 2.200-1.400 3.400 1.400 3.400-3 2.200-.900 3.600-3.700-.300L12 24.200l-2.900-2.300-3.700.300-.900-3.600-3-2.200L2.900 13 1.500 9.600l3-2.200.900-3.600 3.700.300z" transform="translate(0 -1)" />
        <path className={s.tick} pathLength={1} d="m7.500 12.300 3.200 3.200 5.900-6.500" />
      </svg>
      {label}
    </span>
  );
}
