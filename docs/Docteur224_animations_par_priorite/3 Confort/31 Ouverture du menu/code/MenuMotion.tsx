import { Children, type CSSProperties, type ReactNode } from "react";
import s from "./MenuMotion.module.css";

/** Les trois barres qui deviennent une croix. À mettre dans le bouton du menu. */
export function MenuIcon({ open }: { open: boolean }) {
  return (
    <span className={open ? `${s.icon} ${s.cross}` : s.icon} aria-hidden="true">
      <i /><i /><i />
    </span>
  );
}

/** Les liens du menu : chaque enfant arrive juste après le précédent. */
export function MenuItems({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <ul className={open ? `${s.items} ${s.shown}` : s.items}>
      {Children.toArray(children).map((child, i) => (
        <li key={i} style={{ "--i": Math.min(i, 8) } as CSSProperties}>{child}</li>
      ))}
    </ul>
  );
}
