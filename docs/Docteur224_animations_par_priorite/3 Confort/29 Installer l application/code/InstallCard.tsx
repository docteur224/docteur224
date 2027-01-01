import type { ReactNode } from "react";
import s from "./InstallCard.module.css";

type Props = {
  /** L'icône de l'app, ex. <img src="/icon-192.png" alt="" /> */
  icon: ReactNode;
  title: string;
  text: string;
  onInstall: () => void;
  onLater: () => void;
};

export default function InstallCard({ icon, title, text, onInstall, onLater }: Props) {
  return (
    <div className={s.card}>
      <div className={s.phone} aria-hidden="true">
        <i /><i /><i /><i />
        <span className={s.app}>{icon}</span>
        <i /><i /><i /><i />
      </div>
      <div className={s.body}>
        <b>{title}</b>
        <p>{text}</p>
        <div className={s.actions}>
          <button type="button" className={s.yes} onClick={onInstall}>Installer</button>
          <button type="button" className={s.no} onClick={onLater}>Plus tard</button>
        </div>
      </div>
    </div>
  );
}
