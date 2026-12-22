"use client";

import { useState } from "react";
import { formatDateIntl } from "@/lib/dates";
import { NOMS_OUTILS } from "./Conversations";
import { Carte, Charge, useLecture } from "./communs";

interface Stats {
  conversations: number;
  humain: number;
  resolues: number;
  reponses_ia: number;
  sans_reponse: number;
  erreurs: number;
  par_jour: { jour: string; ia: number; humain: number }[];
  outils: { cle: string; nb: number }[];
  motifs: { libelle: string; nb: number }[];
  questions: { rang: number; contenu: string; cree_le: string; conversation_id: string }[];
}

/* Paire vérifiée (daltonisme et contraste) sur fond clair comme sur fond sombre. */
const IA = "#2e9cca";
const HUMAIN = "#c2571a";
const jourCourt = (iso: string) => formatDateIntl(iso, { day: "numeric", month: "short" });

export default function Statistiques({ onOuvrir }: { onOuvrir: (conversation: string) => void }) {
  const [jours, setJours] = useState(30);
  const lecture = useLecture<Stats>(`statistiques?jours=${jours}`);
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Période" className="flex gap-2">
        {[7, 30].map((j) => (
          <button
            key={j}
            type="button"
            aria-pressed={jours === j}
            onClick={() => setJours(j)}
            className={`min-h-[36px] rounded-full border-[1.5px] px-[14px] text-[12.5px] font-bold ${
              jours === j ? "border-teal bg-teal-soft text-blue" : "border-line bg-white text-muted hover:bg-bg"
            }`}
          >
            {j} derniers jours
          </button>
        ))}
      </div>
      <Charge lecture={lecture}>
        {(s) => {
          const part = s.conversations ? Math.round(((s.conversations - s.humain) / s.conversations) * 100) : null;
          return (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Chiffre titre="Conversations" valeur={s.conversations} detail={`${s.resolues} marquée(s) résolue(s)`} />
                <Chiffre
                  titre="Traitées par l’IA seule"
                  valeur={part === null ? "–" : `${part} %`}
                  detail={`${s.humain} passée(s) à l’équipe`}
                />
                <Chiffre titre="Réponses de l’IA" valeur={s.reponses_ia} detail={`${s.erreurs} erreur(s)`} />
                <Chiffre titre="Questions sans réponse" valeur={s.sans_reponse} detail="à compléter dans la base" />
              </div>
              <Volume jours={s.par_jour} />
              <div className="grid gap-4 lg:grid-cols-2">
                <Carte titre="Outils les plus appelés">
                  <Classement lignes={s.outils.map((o) => ({ nom: NOMS_OUTILS[o.cle] ?? o.cle, nb: o.nb }))} />
                </Carte>
                <Carte titre="Motifs de passage à l’équipe">
                  <Classement lignes={s.motifs.map((m) => ({ nom: m.libelle, nb: m.nb }))} />
                </Carte>
              </div>
              <Carte titre="Questions sans réponse" aide="Écrivez l’article manquant dans la base de connaissances : l’IA saura répondre la prochaine fois.">
                {s.questions.length === 0 ? (
                  <p className="text-[13px] text-muted">Aucune sur la période.</p>
                ) : (
                  <ul>
                    {s.questions.map((x) => (
                      <li key={x.rang} className="border-b border-line last:border-b-0">
                        <button type="button" onClick={() => onOuvrir(x.conversation_id)} className="block w-full py-2.5 text-left hover:underline">
                          <span className="line-clamp-2 text-[13.5px]">{x.contenu}</span>
                          <small className="text-[12px] text-muted">{jourCourt(x.cree_le)}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Carte>
            </>
          );
        }}
      </Charge>
    </div>
  );
}

function Chiffre({ titre, valeur, detail }: { titre: string; valeur: string | number; detail: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-[15px]">
      <small className="block text-[12.5px] font-semibold text-muted">{titre}</small>
      <b className="mt-1 block text-[26px] font-extrabold leading-tight">{valeur}</b>
      <small className="text-[12px] text-muted">{detail}</small>
    </div>
  );
}

function Classement({ lignes }: { lignes: { nom: string; nb: number }[] }) {
  if (!lignes.length) return <p className="text-[13px] text-muted">Rien sur la période.</p>;
  const max = Math.max(...lignes.map((l) => l.nb));
  return (
    <ul className="space-y-2.5">
      {lignes.map((l) => (
        <li key={l.nom} className="text-[13px]">
          <span className="flex justify-between gap-3">
            {l.nom} <b>{l.nb}</b>
          </span>
          <span aria-hidden className="mt-1 block h-[8px] rounded-r" style={{ width: `${(l.nb / max) * 100}%`, background: IA }} />
        </li>
      ))}
    </ul>
  );
}

/** Colonnes empilées par jour, avec détail au survol et tableau équivalent. */
function Volume({ jours }: { jours: Stats["par_jour"] }) {
  const [vu, setVu] = useState<number | null>(null);
  const max = Math.max(1, ...jours.map((j) => j.ia + j.humain));
  const detail = vu === null ? null : jours[vu];
  return (
    <Carte titre="Conversations par jour">
      <div className="flex min-h-[20px] flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink">
        <Legende couleur={IA} texte={detail ? `IA seule : ${detail.ia}` : "IA seule"} />
        <Legende couleur={HUMAIN} texte={detail ? `Avec l’équipe : ${detail.humain}` : "Avec l’équipe"} />
        {detail && <b className="ml-auto">{jourCourt(detail.jour)}</b>}
      </div>
      <div aria-hidden>
        <div className="flex gap-2">
          <div className="flex h-[150px] flex-col justify-between text-right text-[11.5px] text-muted">
            <span>{max}</span>
            <span>0</span>
          </div>
          <div className="flex h-[150px] flex-1 items-end border-b border-t border-line" onMouseLeave={() => setVu(null)}>
            {jours.map((j, i) => (
              <div
                key={j.jour}
                onMouseEnter={() => setVu(i)}
                onClick={() => setVu(i)}
                className={`flex h-full flex-1 flex-col items-center justify-end gap-[2px] px-px ${vu === i ? "bg-bg" : ""}`}
              >
                {j.humain > 0 && (
                  <span className="w-full max-w-[22px] rounded-t" style={{ height: `${(j.humain / max) * 96}%`, background: HUMAIN }} />
                )}
                {j.ia > 0 && (
                  <span
                    className={`w-full max-w-[22px] ${j.humain ? "" : "rounded-t"}`}
                    style={{ height: `${(j.ia / max) * 96}%`, background: IA }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1.5 flex justify-between pl-5 text-[11.5px] text-muted">
          <span>{jourCourt(jours[0].jour)}</span>
          <span>{jourCourt(jours[jours.length - 1].jour)}</span>
        </div>
      </div>
      <details className="text-[12.5px]">
        <summary className="cursor-pointer font-semibold text-muted">Voir les chiffres</summary>
        <table className="mt-2 w-full max-w-[420px] text-left">
          <thead>
            <tr className="text-muted"><th>Jour</th><th>IA seule</th><th>Avec l’équipe</th></tr>
          </thead>
          <tbody>
            {jours.map((j) => (
              <tr key={j.jour}><td>{jourCourt(j.jour)}</td><td>{j.ia}</td><td>{j.humain}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </Carte>
  );
}

const Legende = ({ couleur, texte }: { couleur: string; texte: string }) => (
  <span className="flex items-center gap-1.5">
    <i aria-hidden className="h-[10px] w-[10px] rounded-[3px]" style={{ background: couleur }} />
    {texte}
  </span>
);
