"use client";

import Dialogue from "@/components/site/Dialogue";
import { formatTelephone, numeroComposable } from "@/lib/rdv-utils";

/*
 * « Trop tard pour annuler/modifier en ligne. »
 *
 * À moins d'une heure du rendez-vous, le patient ne peut plus l'annuler ni le
 * déplacer lui-même (le garde de la base refuse de toute façon). On le lui dit
 * clairement et on l'oriente vers le téléphone du cabinet, seul à pouvoir
 * encore libérer le créneau pour un autre patient.
 */
export default function DialogueDelaiRdv({
  telephone,
  action = "annuler",
  onFermer,
}: {
  /** Numéro à composer (secrétariat du médecin, sinon standard du lieu). */
  telephone: string;
  /** Ce que le patient tentait de faire — n'affecte que le libellé. */
  action?: "annuler" | "modifier";
  onFermer: () => void;
}) {
  const tel = numeroComposable(telephone);
  const verbe = action === "modifier" ? "modifier" : "annuler";

  return (
    <Dialogue
      titre={`Trop tard pour ${verbe} en ligne`}
      icone={
        <span
          aria-hidden
          className="grid h-9 w-9 place-items-center rounded-[11px] bg-amber-soft text-[15px]"
        >
          ⏱️
        </span>
      }
      sousTitre="À moins d'une heure du rendez-vous."
      onFermer={onFermer}
    >
      <div className="space-y-3 p-4">
        <p className="text-[13px] leading-relaxed text-ink">
          Ce rendez-vous commence dans moins d’une heure : il ne peut plus être {verbe} depuis
          votre espace. Si vous avez un empêchement, <b>prévenez directement le cabinet</b> — il
          pourra encore libérer le créneau pour un autre patient.
        </p>

        {telephone ? (
          <div className="rounded-2xl border border-line bg-bg p-4 text-center">
            <p className="text-[12px] font-bold uppercase tracking-wide text-muted">
              Téléphone du cabinet
            </p>
            <p className="mt-1 text-[18px] font-extrabold text-ink">{formatTelephone(telephone)}</p>
            <a
              href={`tel:${tel}`}
              className="mt-3 inline-block w-full rounded-[11px] bg-teal px-4 py-3 text-[13.5px] font-bold text-white hover:bg-teal-hover"
            >
              📞 Appeler le cabinet
            </a>
          </div>
        ) : (
          <p className="rounded-2xl border border-line bg-bg p-4 text-center text-[13px] text-muted">
            Aucun numéro n’est renseigné pour ce cabinet. Retrouvez ses coordonnées sur la fiche du
            médecin.
          </p>
        )}

        <button
          type="button"
          onClick={onFermer}
          className="w-full rounded-[11px] border-[1.5px] border-line bg-white px-4 py-3 text-[13.5px] font-bold text-blue hover:bg-bg"
        >
          Fermer
        </button>
      </div>
    </Dialogue>
  );
}
