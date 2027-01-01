import type { CSSProperties, ReactNode } from "react";
import s from "./EmptyState.module.css";

type Props = {
  title: string;
  text: string;
  /** Le bouton, ex. « Trouver un médecin » */
  action: ReactNode;
};

const DAYS = [[38, 62], [60, 62], [82, 62], [38, 82], [60, 82]];

export default function EmptyState({ title, text, action }: Props) {
  return (
    <div className={s.empty}>
      <svg className={s.art} viewBox="0 0 120 120" aria-hidden="true">
        <rect className={s.page} x="18" y="24" width="84" height="78" rx="14" />
        <path className={s.head} d="M18 46V38a14 14 0 0 1 14-14h56a14 14 0 0 1 14 14v8z" />
        <path className={s.hook} d="M42 16v14M78 16v14" />
        {DAYS.map(([x, y], i) => (
          <circle key={i} className={s.day} style={{ "--i": i } as CSSProperties} cx={x} cy={y} r="5.500" />
        ))}
        <g className={s.add}>
          <circle cx="86" cy="86" r="17" />
          <path d="M86 78.500v15M78.500 86h15" />
        </g>
      </svg>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className={s.action}>{action}</div>
    </div>
  );
}
