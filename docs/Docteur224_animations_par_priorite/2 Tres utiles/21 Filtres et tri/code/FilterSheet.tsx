"use client";

import { useEffect, useRef, type ReactNode } from "react";
import s from "./FilterSheet.module.css";

type Props = { open: boolean; title: string; onClose: () => void; children: ReactNode };

export default function FilterSheet({ open, title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      d.classList.remove(s.closing);
      if (!d.open) d.showModal(); // gère le focus et bloque l'arrière-plan
      return;
    }
    if (!d.open) return;
    d.classList.add(s.closing); // redescend, puis se ferme vraiment
    const t = setTimeout(() => d.close(), 200);
    return () => clearTimeout(t);
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={s.sheet}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={s.inner}>
        <div className={s.top}>
          <h2>{title}</h2>
          <button type="button" className={s.close} onClick={onClose}>Fermer</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
