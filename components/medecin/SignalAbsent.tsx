import Link from "next/link";
import { Eye, TriangleAlert } from "@/components/vitalis/icones";
import { formatDateCourte } from "@/lib/dates";
import { APPARENCE_NIVEAU, detailAbsences, estSignale } from "@/lib/suivi-absence";
import type { SignalAbsence } from "@/lib/suivi-absence-donnees";

/**
 * Absences passées d'un patient, à côté de son nom. Le signal INFORME : il ne
 * bloque ni ne préfère aucune action, et mène au suivi d'absence du patient.
 * Un patient sans absence n'en porte pas.
 */
export default function SignalAbsent({ signal, cle, nom }: {
  signal: SignalAbsence | undefined;
  cle: string;
  nom: string;
}) {
  if (!signal || !estSignale(signal.niveau)) return null;
  const { libelle, court } = APPARENCE_NIVEAU[signal.niveau];
  const Pictogramme = signal.niveau === "a_risque" ? TriangleAlert : Eye;
  const detail = detailAbsences(signal)
    + (signal.derniereAbsence ? ` · dernière le ${formatDateCourte(signal.derniereAbsence)}` : "");
  return (
    <Link
      href={`/espace-medecin/suivi-absence?patient=${encodeURIComponent(cle)}`}
      className="vt-statut vt-statut-lien vt-ton-attente" data-infobulle={detail}
      aria-label={`${libelle} : ${detail}, ${nom}. Ouvrir le suivi d’absence.`}
    >
      <Pictogramme taille={14} trait={2} />
      {signal.absences} absence{signal.absences > 1 ? "s" : ""} · {court}
    </Link>
  );
}
