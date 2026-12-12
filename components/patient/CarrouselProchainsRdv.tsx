"use client";

import Link from "next/link";
import { capitaliser, depuisISO, JOURS_LONGS, MOIS_LONGS } from "@/lib/dates";
import type { RendezVousPatient } from "@/lib/patient";
import { libelleStatutPatient, statutAffiche } from "@/lib/statuts-rdv";

/*
 * Carrousel « Prochains rendez-vous » de l'accueil patient MOBILE.
 *
 * Reprend la mise en page de la maquette cible (avatar à initiales, badge de
 * statut, filet, lignes date/lieu, gros bouton « Voir le détail »), mais avec
 * les jetons de couleur de Docteur224 — pas le bleu marine de la maquette.
 *
 * Classes propres `.rdv-carrousel` / `.rdv-card` (mobile.css) : on NE réutilise
 * pas `.appt` (carte partagée avec /mes-rendez-vous) pour ne pas la déformer.
 * Les teintes de badge, elles, restent celles de `.badge` déjà en place.
 */

/* Teinte du badge, identique à CarteRdv : on mappe l'état affiché. */
const BADGE: Record<string, string> = {
  en_attente: "wait",
  confirme: "ok",
  present: "now",
  honore: "ok",
  absent: "no",
  annule: "muted",
  a_qualifier: "muted",
};

/** Initiales du praticien (« Dr Léa Maurin » → « LM »), titres ignorés. */
function initiales(nom: string): string {
  const titres = new Set(["dr", "dre", "pr", "m", "mme", "mlle"]);
  const mots = nom
    .split(/\s+/)
    .filter((m) => m && !titres.has(m.toLowerCase().replace(/\.$/, "")));
  const lettres = mots
    .slice(0, 2)
    .map((m) => m[0]?.toUpperCase() ?? "")
    .join("");
  return lettres || nom.slice(0, 2).toUpperCase();
}

/** « Jeudi 25 juin, 9h30 ». */
function dateLongue(iso: string, heure: string): string {
  const d = depuisISO(iso);
  const jour = capitaliser(JOURS_LONGS[d.getDay()]);
  const h = heure.slice(0, 5).replace(":", "h");
  return `${jour} ${d.getDate()} ${MOIS_LONGS[d.getMonth()]}, ${h}`;
}

export default function CarrouselProchainsRdv({
  rdvs,
}: {
  rdvs: RendezVousPatient[];
}) {
  return (
    <div className="rdv-carrousel" role="list">
      {rdvs.map((rdv) => {
        const badge = BADGE[statutAffiche(rdv)] ?? "muted";
        const libelle = libelleStatutPatient(rdv);
        const pourUnProche = rdv.procheId !== undefined;
        return (
          <article className="rdv-card" role="listitem" key={rdv.id}>
            <div className="rdv-card-tete">
              <span className="rdv-ava" aria-hidden>
                {initiales(rdv.medecinNom)}
              </span>
              <div className="rdv-card-qui">
                <b>{rdv.medecinNom}</b>
                <small>{rdv.specialite}</small>
              </div>
              <span className={`badge ${badge}`}>{libelle}</span>
            </div>

            <div className="rdv-card-hr" />

            <div className="rdv-card-det">
              <span className="ic" aria-hidden>
                📅
              </span>
              <span>{dateLongue(rdv.date, rdv.heure)}</span>
            </div>
            <div className="rdv-card-det">
              <span className="ic" aria-hidden>
                📍
              </span>
              <span>
                {rdv.etablissementNom} · {rdv.ville}
              </span>
            </div>
            {pourUnProche && (
              <div className="rdv-card-det">
                <span className="ic" aria-hidden>
                  👤
                </span>
                <span>Pour : {rdv.pourQui}</span>
              </div>
            )}

            <Link
              href={`/mes-rendez-vous/${rdv.id}`}
              className="rdv-card-cta"
              aria-label={`Voir le détail du rendez-vous avec ${rdv.medecinNom}`}
            >
              Voir le détail
              <span aria-hidden> →</span>
            </Link>
          </article>
        );
      })}
    </div>
  );
}
