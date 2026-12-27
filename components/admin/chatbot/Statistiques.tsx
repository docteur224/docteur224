"use client";

import { useState } from "react";
import { Carte, EtatVide, Indicateur, Indicateurs } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { GrapheEmpile } from "@/components/vitalis/graphes";
import { Bot, ChevronRight, CircleCheck, CircleHelp, MessageSquare, Users } from "@/components/vitalis/icones";
import { formatDateIntl } from "@/lib/dates";
import { NOMS_OUTILS } from "./Conversations";
import { Charge, useLecture } from "./communs";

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

const PERIODES = [
  { cle: "7", libelle: "7 derniers jours" },
  { cle: "30", libelle: "30 derniers jours" },
] as const;
const jourCourt = (iso: string) => formatDateIntl(iso, { day: "numeric", month: "short" });
const pluriel = (n: number, mot: string) => `${n.toLocaleString("fr-FR")} ${mot}${n > 1 ? "s" : ""}`;

export default function Statistiques({ onOuvrir }: { onOuvrir: (conversation: string) => void }) {
  const [jours, setJours] = useState<"7" | "30">("30");
  const lecture = useLecture<Stats>(`statistiques?jours=${jours}`);
  return (
    <div className="vt-pile">
      <div><Segments libelle="Période" options={PERIODES} valeur={jours} onChange={setJours} /></div>
      <Charge lecture={lecture}>
        {(s) => {
          const seule = s.conversations ? Math.round(((s.conversations - s.humain) / s.conversations) * 100) : null;
          return (
            <div className="vt-pile">
              <Indicateurs>
                <Indicateur libelle="Conversations" icone={MessageSquare} valeur={s.conversations} precision={`${pluriel(s.resolues, "marquée")} résolue${s.resolues > 1 ? "s" : ""}`} />
                <Indicateur libelle="Traitées par l’IA seule" icone={Bot} valeur={seule === null ? null : `${seule} %`} precision={`${pluriel(s.humain, "passée")} à l’équipe`} />
                <Indicateur libelle="Réponses de l’IA" icone={CircleCheck} valeur={s.reponses_ia} precision={pluriel(s.erreurs, "erreur")} />
                <Indicateur libelle="Questions sans réponse" icone={CircleHelp} valeur={s.sans_reponse} precision="à compléter dans la base" />
              </Indicateurs>
              <Carte titre="Conversations par jour">
                {s.conversations === 0 ? (
                  <EtatVide icone={MessageSquare} titre="Aucune conversation sur la période" />
                ) : (
                  <GrapheEmpile
                    titre="Conversations par jour" colonne="Jour" series={["IA seule", "Avec l’équipe"]}
                    points={s.par_jour.map((j) => ({ libelle: jourCourt(j.jour), valeurs: [j.ia, j.humain] }))}
                  />
                )}
              </Carte>
              <div className="vt-duo">
                <Carte titre="Outils les plus appelés">
                  <Classement lignes={s.outils.map((o) => ({ nom: NOMS_OUTILS[o.cle] ?? o.cle, nb: o.nb }))} />
                </Carte>
                <Carte titre="Motifs de passage à l’équipe">
                  <Classement lignes={s.motifs.map((m) => ({ nom: m.libelle, nb: m.nb }))} />
                </Carte>
              </div>
              <Carte titre="Questions sans réponse" description="Écrivez l’article manquant dans la base de connaissances : l’IA saura répondre la prochaine fois." corps={false}>
                {s.questions.length === 0 ? (
                  <EtatVide icone={Users} titre="Aucune question sans réponse sur la période" />
                ) : (
                  s.questions.map((x) => (
                    <button key={x.rang} type="button" className="vt-ligne vt-ligne-lien" onClick={() => onOuvrir(x.conversation_id)}>
                      <span className="vt-ligne-texte">
                        <span className="vt-deux-lignes">{x.contenu}</span>
                        <span className="vt-meta vt-bloc">{jourCourt(x.cree_le)}</span>
                      </span>
                      <ChevronRight taille={16} />
                    </button>
                  ))
                )}
              </Carte>
            </div>
          );
        }}
      </Charge>
    </div>
  );
}

function Classement({ lignes }: { lignes: { nom: string; nb: number }[] }) {
  if (!lignes.length) return <p className="vt-meta">Rien sur la période.</p>;
  const max = Math.max(...lignes.map((l) => l.nb));
  return (
    <ul className="vt-classement">
      {lignes.map((l) => (
        <li key={l.nom}>
          <span>{l.nom}</span>
          <b className="vt-num">{l.nb.toLocaleString("fr-FR")}</b>
          <span className="vt-progression" aria-hidden="true"><span style={{ width: `${(l.nb / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}
