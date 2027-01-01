"use client";

import type { CSSProperties, MouseEvent } from "react";
import s from "./SlotPicker.module.css";

export type Slot = { id: string; label: string; disabled?: boolean };
export type SlotGroup = { title: string; slots: Slot[] };

type Props = {
  /** Ex. [{ title: "Matin", slots: [...] }, { title: "Après-midi", slots: [...] }] */
  groups: SlotGroup[];
  value: string | null;
  onChange: (id: string) => void;
  onConfirm: () => void;
  /** Texte du bouton une fois l'horaire choisi */
  confirmLabel: string;
  emptyLabel?: string;
};

export default function SlotPicker({
  groups, value, onChange, onConfirm, confirmLabel, emptyLabel = "Sélectionnez un horaire",
}: Props) {
  const ready = value !== null;

  function pick(e: MouseEvent<HTMLButtonElement>, id: string) {
    const b = e.currentTarget;
    // Le bleu part du doigt (ou du centre au clavier : detail vaut 0)
    if (e.detail > 0) {
      const r = b.getBoundingClientRect();
      b.style.setProperty("--x", `${e.clientX - r.left}px`);
      b.style.setProperty("--y", `${e.clientY - r.top}px`);
    }
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      b.animate(
        [{ transform: "none" }, { transform: "scale(.93)" }, { transform: "scale(1.05)" }, { transform: "none" }],
        { duration: 300, easing: "ease-out" },
      );
    }
    onChange(id);
  }

  return (
    <>
      {groups.map((group) => (
        <section key={group.title}>
          <h3 className={s.title}>{group.title}</h3>
          <div className={s.grid}>
            {group.slots.map((slot, i) => (
              <button
                key={slot.id}
                type="button"
                className={s.slot}
                style={{ "--i": i } as CSSProperties}
                disabled={slot.disabled}
                aria-pressed={slot.id === value}
                onClick={(e) => pick(e, slot.id)}
              >
                <span>{slot.label}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <div className={s.bar}>
        <button
          type="button"
          className={ready ? `${s.go} ${s.ready}` : s.go}
          disabled={!ready}
          onClick={onConfirm}
        >
          {/* La clé relance l'animation du texte à chaque choix */}
          <span key={value ?? "vide"}>{ready ? confirmLabel : emptyLabel}</span>
        </button>
      </div>
    </>
  );
}
