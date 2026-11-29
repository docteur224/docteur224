"use client";

import { useState } from "react";
import Dialogue from "@/components/site/Dialogue";
import { annulerRdvMedecin } from "@/lib/pro";
import { motifsAnnulationRdv } from "@/lib/statuts-rdv";

/*
 * Demander le motif d'une annulation, puis annuler.
 *
 * Le motif n'est pas une formalité : une semaine plus tard, c'est la seule
 * chose qui distingue un patient décommandé d'une erreur de saisie, et c'est
 * ce que lira celui qui reprendra le dossier. La base l'exige désormais pour
 * toute annulation par un professionnel (migration 0096) ; cet écran est la
 * façon de le fournir, partagée par le tableau de bord du praticien et
 * l'écran de son secrétariat.
 *
 * `parLePraticien` choisit le point de vue des motifs proposés : le médecin
 * dit « je suis indisponible », son secrétariat « le praticien est
 * indisponible ». Voir `motifsAnnulationRdv`.
 */
export default function DialogueAnnulationRdv({
  rdvId,
  sousTitre,
  parLePraticien,
  onFermer,
  apres,
}: {
  rdvId: string;
  /** Qui et quand — « Alpha Condé · lundi 30 novembre à 10:00 ». */
  sousTitre: string;
  parLePraticien: boolean;
  onFermer: () => void;
  /** Rechargement de la liste appelante, une fois l'annulation faite. */
  apres: () => void;
}) {
  const [motif, setMotif] = useState("");
  const [autre, setAutre] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  const retenu = motif === "autre" ? autre.trim() : motif;

  async function annuler() {
    if (!retenu || enCours) return;
    setEnCours(true);
    setErreur("");
    const res = await annulerRdvMedecin(rdvId, retenu);
    setEnCours(false);
    if (res.erreur) return setErreur(res.erreur);
    apres();
    onFermer();
  }

  return (
    <Dialogue
      titre="Annuler le rendez-vous"
      icone={
        <span
          aria-hidden
          className="grid h-9 w-9 place-items-center rounded-[11px] bg-red-soft text-[15px]"
        >
          ✖️
        </span>
      }
      sousTitre={sousTitre}
      onFermer={onFermer}
      pied={
        <>
          <button
            type="button"
            className="flex-1 rounded-[10px] border-[1.5px] border-line bg-white px-4 py-2 text-[12.5px] font-bold text-blue"
            onClick={onFermer}
          >
            Revenir
          </button>
          <button
            type="button"
            onClick={annuler}
            disabled={!retenu || enCours}
            className="flex-1 rounded-[10px] bg-red px-4 py-2 text-[12.5px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {enCours ? "Annulation…" : "Annuler et prévenir le patient"}
          </button>
        </>
      }
    >
      <div className="p-4">
        <p className="mb-3 text-[12.5px] leading-relaxed text-muted">
          Le motif est obligatoire : dans une semaine, c’est la seule chose qui dira si le patient
          s’était décommandé ou s’il s’agissait d’une erreur. Le patient est prévenu, le créneau est
          libéré, et le rendez-vous reste au dossier marqué annulé.
        </p>
        {motifsAnnulationRdv(parLePraticien).map((m) => (
          <label key={m} className="mb-1.5 flex items-center gap-2 text-[12.5px] font-semibold">
            <input
              type="radio"
              name="motif-annulation-rdv"
              checked={motif === m}
              onChange={() => setMotif(m)}
            />
            {m}
          </label>
        ))}
        <label className="mb-1.5 flex items-center gap-2 text-[12.5px] font-semibold">
          <input
            type="radio"
            name="motif-annulation-rdv"
            checked={motif === "autre"}
            onChange={() => setMotif("autre")}
          />
          Autre motif
        </label>
        {motif === "autre" && (
          <input
            className="w-full rounded-[11px] border border-line bg-white px-[13px] py-2.5 text-[13.5px] outline-none focus:border-teal"
            placeholder="Précisez"
            aria-label="Autre motif d’annulation"
            value={autre}
            onChange={(e) => setAutre(e.target.value)}
          />
        )}
        {erreur && (
          <p role="alert" className="mt-3 text-[12.5px] font-bold text-red">
            ⚠️ {erreur}
          </p>
        )}
      </div>
    </Dialogue>
  );
}
