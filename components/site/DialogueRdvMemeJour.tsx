"use client";

import Dialogue from "@/components/site/Dialogue";
import { capitaliser, formatDateLongue } from "@/lib/dates";

/*
 * « Ce bénéficiaire a déjà un rendez-vous ce jour-là chez ce médecin. »
 *
 * Règle maison : un seul rendez-vous actif par bénéficiaire, même médecin,
 * même jour. On ne propose donc PAS « garder les deux » (contrairement à
 * certains confrères) — seulement conserver l'ancien, ou le remplacer par le
 * nouveau. Le patient garde la main ; rien n'est annulé sans son choix.
 */
export default function DialogueRdvMemeJour({
  beneficiaire,
  date,
  heureAncien,
  heureNouveau,
  medecinNom,
  specialite,
  lieu,
  enCours,
  onConserver,
  onRemplacer,
  onFermer,
}: {
  beneficiaire: string;
  /** Jour commun aux deux rendez-vous (ISO). */
  date: string;
  heureAncien: string;
  heureNouveau: string;
  medecinNom?: string;
  specialite?: string;
  /** Lieu de service (cabinet ou établissement). */
  lieu?: string;
  enCours: boolean;
  onConserver: () => void;
  onRemplacer: () => void;
  onFermer: () => void;
}) {
  const jour = capitaliser(formatDateLongue(date));
  /* « 09:30:00 » (base) comme « 09:30 » (créneau choisi) → « 09h30 ». */
  const fmtHeure = (h: string) => h.slice(0, 5).replace(":", "h");

  /* Fonction de rendu (et non composant interne) : appelée, pas montée, pour
   * ne pas tomber sous « composant créé pendant le rendu ». */
  const carte = (h: string, action: () => void, libelle: string, primaire?: boolean) => (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div
        className="flex items-center gap-3 px-4 py-3 text-[13px] font-bold text-white"
        style={{ background: "var(--blue-encre)" }}
      >
        <span className="flex items-center gap-1.5">📅 {jour}</span>
        <span className="ml-auto flex items-center gap-1.5">🕐 {fmtHeure(h)}</span>
      </div>
      <div className="p-4">
        {(medecinNom || specialite || lieu) && (
          <div className="mb-3">
            {medecinNom && <p className="text-[13.5px] font-extrabold text-ink">{medecinNom}</p>}
            {specialite && <p className="mt-0.5 text-[12.5px] text-muted">{specialite}</p>}
            {lieu && (
              <p className="mt-0.5 flex items-start gap-1 text-[12.5px] text-muted">
                <span aria-hidden>📍</span>
                <span>{lieu}</span>
              </p>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={action}
          disabled={enCours}
          className={`mt-3 w-full rounded-[11px] px-4 py-3 text-[13.5px] font-bold disabled:cursor-not-allowed disabled:opacity-50 ${
            primaire
              ? "bg-teal text-white hover:bg-teal-hover"
              : "border-[1.5px] border-line bg-white text-blue hover:bg-bg"
          }`}
        >
          {enCours ? "…" : libelle}
        </button>
      </div>
    </div>
  );

  return (
    <Dialogue
      titre={`${beneficiaire} a déjà un rendez-vous ce jour-là`}
      icone={
        <span
          aria-hidden
          className="grid h-9 w-9 place-items-center rounded-[11px] bg-amber-soft text-[15px]"
        >
          ⚠️
        </span>
      }
      sousTitre="Un seul rendez-vous par jour est possible chez ce médecin."
      onFermer={onFermer}
    >
      <div className="space-y-3 p-4">
        <p className="text-[12.5px] leading-relaxed text-muted">
          Vous pouvez conserver le rendez-vous déjà prévu, ou l’annuler et le remplacer par le
          nouveau.
        </p>
        {carte(heureAncien, onConserver, "Conserver ce rendez-vous")}
        {carte(heureNouveau, onRemplacer, "Remplacer par le nouveau", true)}
      </div>
    </Dialogue>
  );
}
