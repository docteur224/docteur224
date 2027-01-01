import type { ReactNode } from "react";
import s from "./BookingTicket.module.css";

type Props = {
  date: string;
  time: string;
  /** Ex. [["Médecin", "Dr …"], ["Spécialité", "…"], ["Lieu", "…"]] */
  rows: [string, string][];
  /** true tant que le patient n'est pas connecté */
  locked: boolean;
  /** Bas du ticket : boutons de connexion, puis de confirmation */
  children: ReactNode;
};

export default function BookingTicket({ date, time, rows, locked, children }: Props) {
  return (
    <div className={s.ticket}>
      <div className={s.main}>
        <div className={s.when}><b>{time}</b><span>{date}</span></div>
        <dl>
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </div>
      <div className={s.stub}>
        <svg className={locked ? s.lock : `${s.lock} ${s.open}`} viewBox="0 0 48 48" aria-hidden="true">
          <path className={s.shackle} d="M15 22v-6a9 9 0 0 1 18 0v6" />
          <rect x="9" y="21" width="30" height="22" rx="6" />
          <path className={s.key} d="M24 29.500v5" />
          <path className={s.check} pathLength={1} d="m17.500 32 4.500 4.500 8.500-9" />
        </svg>
        <div key={locked ? "a" : "b"} className={s.swap}>{children}</div>
      </div>
    </div>
  );
}
