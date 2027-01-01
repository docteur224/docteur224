import type { ReactNode } from "react";
import s from "./SuccessCheck.module.css";

/** L'animation se joue une fois, quand le composant apparaît. */
export default function SuccessCheck({ children }: { children: ReactNode }) {
  return (
    <div className={s.wrap} role="status">
      <svg className={s.tick} viewBox="0 0 120 120" aria-hidden="true">
        <circle className={s.disc} cx="60" cy="60" r="54" />
        <circle className={s.ring} cx="60" cy="60" r="54" pathLength={1} />
        <path className={s.mark} d="M37 62l16 16 31-34" pathLength={1} />
      </svg>
      <div className={s.after}>{children}</div>
    </div>
  );
}
