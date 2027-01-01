"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import s from "./HowItWorks.module.css";

export type Step = { icon: ReactNode; title: string; text: string };

export default function HowItWorks({ steps }: { steps: Step[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const [play, setPlay] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Se lance une seule fois, quand la liste est bien visible
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setPlay(true);
        io.disconnect();
      },
      { threshold: 0.5, rootMargin: "0px 0px -20% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <ol ref={ref} className={play ? `${s.steps} ${s.play}` : s.steps}>
      {steps.map((step, i) => (
        <li key={step.title} style={{ "--d": `${0.1 + i * 0.75}s` } as CSSProperties}>
          <span className={s.icon} aria-hidden="true">
            <span>{step.icon}</span>
          </span>
          <div className={s.text}>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
