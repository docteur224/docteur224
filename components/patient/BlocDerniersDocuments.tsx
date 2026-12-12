"use client";

import Link from "next/link";
import { useMesDocuments } from "@/lib/documents";
import { libelleType, iconeType } from "@/lib/types-document";
import { formatDateCourte } from "@/lib/dates";
import { Squelette } from "@/components/ui/Squelette";

/*
 * Carte « Derniers documents » du tableau de bord patient (web).
 *
 * Les pièces du dossier du patient connecté (RLS), les plus récentes d'abord ;
 * on n'en montre que quelques-unes, « Tous » renvoie à l'écran complet. Aucun
 * document → message d'attente, jamais de bloc vide.
 */

/** Nombre de documents montrés dans l'aperçu. */
const APERCU = 4;

export default function BlocDerniersDocuments() {
  const { documents, chargement } = useMesDocuments();
  const recents = documents.slice(0, APERCU);

  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-[14px] flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-extrabold">Derniers documents</h3>
        <Link href="/patient/documents" className="text-[13px] font-bold text-teal hover:underline">
          Tous
        </Link>
      </div>
      {chargement ? (
        <Squelette className="h-[60px] rounded-2xl" />
      ) : recents.length === 0 ? (
        <p className="py-1 text-[13px] text-muted">Aucun document pour le moment.</p>
      ) : (
        <div className="flex flex-col">
          {recents.map((d) => (
            <Link
              key={d.id}
              href="/patient/documents"
              className="-mx-2 flex items-center gap-3 rounded-lg border-b border-line px-2 py-3 transition-colors last:border-b-0 hover:bg-bg"
            >
              <span
                className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-teal-soft text-base"
                aria-hidden
              >
                {iconeType(d.type)}
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-[13.5px] font-bold text-blue">
                  {d.titre || libelleType(d.type)}
                </strong>
                <span className="block truncate text-[12px] text-muted">
                  {libelleType(d.type)} · {d.medecinNom}
                </span>
              </span>
              <span className="flex-none whitespace-nowrap text-[12px] text-muted">
                {formatDateCourte(d.creeLe.slice(0, 10))}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
