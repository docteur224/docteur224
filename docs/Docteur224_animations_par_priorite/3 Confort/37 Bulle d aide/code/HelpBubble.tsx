"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import s from "./HelpBubble.module.css";

type Props = {
  /** L'icône de la bulle */
  icon: ReactNode;
  /** Le contenu de l'aide */
  children: ReactNode;
};

export default function HelpBubble({ icon, children }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  function toggle(next: boolean) {
    const b = button.current?.getBoundingClientRect();
    const p = panel.current;
    if (b && p) {
      // Le cercle part du centre de la bulle
      p.style.setProperty("--x", `${b.left + b.width / 2 - p.offsetLeft}px`);
      p.style.setProperty("--y", `${b.top + b.height / 2 - p.offsetTop}px`);
      p.getBoundingClientRect(); // applique la position avant l'ouverture
    }
    setOpen(next);
    requestAnimationFrame(() => (next ? close : button).current?.focus({ preventScroll: true }));
  }

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") toggle(false); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [open]);

  return (
    <>
      <button ref={button} type="button" className={s.bubble} aria-label="Ouvrir l'aide" aria-expanded={open} onClick={() => toggle(true)}>
        {icon}
      </button>
      <div ref={panel} className={open ? `${s.panel} ${s.open}` : s.panel} role="dialog" aria-label="Aide" inert={!open}>
        <button ref={close} type="button" className={s.close} aria-label="Fermer l'aide" onClick={() => toggle(false)}>✕</button>
        <div className={s.body}>{children}</div>
      </div>
    </>
  );
}
