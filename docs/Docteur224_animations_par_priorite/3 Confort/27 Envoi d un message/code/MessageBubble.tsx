import type { ReactNode } from "react";
import s from "./MessageBubble.module.css";

type Props = {
  mine: boolean;
  /** true seulement pour un message qui vient d'arriver, pas pour l'historique */
  isNew?: boolean;
  /** Pour mes messages */
  status?: "sending" | "sent" | "error";
  onRetry?: () => void;
  children: ReactNode;
};

export default function MessageBubble({ mine, isNew, status, onRetry, children }: Props) {
  return (
    <div className={`${s.line} ${mine ? s.mine : s.theirs} ${isNew ? s.fresh : ""}`}>
      <div>
        <div className={s.bubble}>{children}</div>
        {mine && status && (
          <div className={s.status} role="status">
            {status === "error" ? (
              <button type="button" className={s.retry} onClick={onRetry}>Non envoyé. Réessayer</button>
            ) : (
              <span key={status}>{status === "sending" ? "Envoi…" : "Envoyé ✓"}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
