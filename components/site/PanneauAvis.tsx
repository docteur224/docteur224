import Etoiles from "@/components/site/Etoiles";
import RatingBars from "@/components/site/RatingBars";
import SignalerAvis from "@/components/site/SignalerAvis";
import { MOIS_LONGS } from "@/lib/dates";
import { repartitionNotes, type AvisPublic } from "@/lib/donnees";

/*
 * Volet « Avis » de la fiche médecin : note moyenne, répartition par étoile,
 * puis la liste des avis publiés avec la réponse du médecin quand il y en a.
 *
 * Composant serveur : les avis arrivent déjà chargés par la page. Seule la
 * synthèse animée (RatingBars) est cliente.
 */

/** « 14 mars 2026 » à partir d'un timestamptz Postgres. */
function dateLisible(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getDate()} ${MOIS_LONGS[d.getMonth()]} ${d.getFullYear()}`;
}

function Initiale({ auteur }: { auteur: string }) {
  return (
    <span
      aria-hidden
      className="grid h-9 w-9 flex-none place-items-center rounded-full bg-teal-soft text-[13px] font-extrabold text-blue"
    >
      {auteur.charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export default function PanneauAvis({
  avis,
  nomMedecin,
}: {
  avis: AvisPublic[];
  nomMedecin: string;
}) {
  // Comptés sur la liste affichée elle-même (avis publiés seulement) : les
  // barres, la moyenne et la liste ne peuvent pas se contredire.
  const counts = repartitionNotes(avis).lignes.map((l) => l.nb) as [
    number, number, number, number, number,
  ];

  return (
    <div className="px-[26px] py-6">
      <RatingBars counts={counts} />

      {/* ===== Liste des avis ===== */}
      <ul className="mt-6 flex flex-col gap-[14px] empty:hidden">
        {avis.map((a) => (
          <li key={a.id} className="rounded-2xl border border-line bg-white p-[18px]">
            <div className="flex items-start gap-3">
              <Initiale auteur={a.auteur} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <b className="text-[13.5px] font-extrabold">{a.auteur}</b>
                  <span className="rounded-md bg-green-soft px-[7px] py-[2px] text-[10px] font-bold text-green">
                    ✔ Consultation vérifiée
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <Etoiles note={a.note} />
                  <small className="text-[11.5px] text-muted">{dateLisible(a.creeLe)}</small>
                </div>
                {a.commentaire && (
                  <p className="mt-2 text-[13px] leading-[1.6] text-ink-soft">{a.commentaire}</p>
                )}

                {a.reponseMedecin && (
                  <div className="mt-3 rounded-xl border-l-[3px] border-teal bg-teal-soft/50 px-[14px] py-[11px]">
                    <b className="block text-[12px] font-extrabold text-blue">
                      Réponse de {nomMedecin}
                    </b>
                    <p className="mt-1 text-[12.5px] leading-[1.6] text-ink-soft">
                      {a.reponseMedecin}
                    </p>
                    {a.reponseLe && (
                      <small className="mt-1 block text-[11px] text-muted">
                        {dateLisible(a.reponseLe)}
                      </small>
                    )}
                  </div>
                )}

                {/* Sans ce bouton, la file de modération ne se remplirait
                    jamais : les avis sont publiés dès leur dépôt. */}
                <SignalerAvis avisId={a.id} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
