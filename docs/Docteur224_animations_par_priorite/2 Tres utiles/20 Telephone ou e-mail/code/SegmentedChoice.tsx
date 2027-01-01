"use client";

import type { CSSProperties, ReactNode } from "react";
import s from "./SegmentedChoice.module.css";

type Props<T extends string> = {
  label: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
};

export default function SegmentedChoice<T extends string>({ label, options, value, onChange }: Props<T>) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="group" aria-label={label} className={s.box} style={{ "--n": options.length, "--i": at } as CSSProperties}>
      <i aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
