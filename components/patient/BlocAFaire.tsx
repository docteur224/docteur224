"use client";

import Link from "next/link";
import { useConversationsPatient } from "@/lib/conversations";
import { useMesAvis } from "@/lib/avis";
import type { RendezVousPatient } from "@/lib/patient";
import { Squelette } from "@/components/ui/Squelette";

/*
 * Carte « À faire » du tableau de bord patient (web).
 *
 * Rassemble ce qui appelle une action du patient :
 *  - les conversations où le médecin a répondu sans que ce soit encore lu ;
 *  - les consultations honorées pas encore notées (avis à donner).
 *
 * Les rendez-vous viennent du parent (déjà chargés, source unique du décompte
 * « RDV passés ») ; avis et messages sont lus ici. Rien à faire → message
 * d'attente, jamais de bloc vide.
 */
export default function BlocAFaire({
  rdvs,
  chargementRdvs,
}: {
  rdvs: RendezVousPatient[];
  chargementRdvs: boolean;
}) {
  const { conversations, chargement: chargementConv } = useConversationsPatient(0);
  const { avis, chargement: chargementAvis } = useMesAvis();

  const chargement = chargementRdvs || chargementConv || chargementAvis;

  // Le médecin a répondu et le patient n'a pas encore lu.
  const messages = conversations.filter((c) => c.nonLus > 0);
  // Consultations honorées dont le patient n'a pas encore déposé d'avis.
  const notes = new Set(avis.map((a) => a.rendezVousId));
  const aNoter = rdvs.filter((r) => r.statut === "honore" && !notes.has(r.id));

  const vide = !chargement && messages.length === 0 && aNoter.length === 0;

  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <h3 className="mb-[14px] text-[15px] font-extrabold">À faire</h3>
      {chargement ? (
        <Squelette className="h-[72px] rounded-2xl" />
      ) : vide ? (
        <div className="py-2 text-center">
          <p className="text-[14px] font-bold text-blue">Rien à faire pour le moment</p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted">
            Les réponses des médecins et les avis à donner apparaîtront ici.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {messages.map((c) => (
            <Link
              key={`msg-${c.medecinId}`}
              href={`/patient/messages?medecin=${c.medecinId}`}
              className="flex items-center gap-3 rounded-xl border border-line px-3 py-[11px] transition-colors hover:bg-bg"
            >
              <span
                className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-teal-soft text-base"
                aria-hidden
              >
                💬
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-[13.5px] font-bold text-blue">
                  Réponse de {c.medecin}
                </strong>
                <span className="block truncate text-[12px] text-muted">{c.dernierMessage}</span>
              </span>
              <span className="flex-none rounded-full bg-teal px-2 py-[2px] text-[11px] font-bold text-white">
                {c.nonLus}
              </span>
            </Link>
          ))}
          {aNoter.map((r) => (
            <Link
              key={`avis-${r.id}`}
              href={`/mes-rendez-vous/${r.id}`}
              className="flex items-center gap-3 rounded-xl border border-line px-3 py-[11px] transition-colors hover:bg-bg"
            >
              <span
                className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-amber-soft text-base"
                aria-hidden
              >
                ⭐
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-[13.5px] font-bold text-blue">
                  Donner votre avis
                </strong>
                <span className="block truncate text-[12px] text-muted">
                  Consultation avec {r.medecinNom}
                </span>
              </span>
              <span className="flex-none text-lg text-muted-soft" aria-hidden>
                ›
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
