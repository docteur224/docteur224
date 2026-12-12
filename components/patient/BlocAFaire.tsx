"use client";

import { useState } from "react";
import Link from "next/link";
import { useConversationsPatient } from "@/lib/conversations";
import { useMesAvis } from "@/lib/avis";
import type { RendezVousPatient } from "@/lib/patient";
import { Squelette } from "@/components/ui/Squelette";
import PopupDonnerAvis from "@/components/patient/PopupDonnerAvis";

/** Nombre d'actions montrées avant « Voir plus ». */
const APERCU = 4;

/** Une ligne de la liste « À faire », quelle que soit sa nature. */
interface Action {
  cle: string;
  icone: string;
  fondIcone: string;
  titre: string;
  sousTitre: string;
  /** Message : lien vers la conversation ; la pastille porte le nombre de non-lus. */
  href?: string;
  pastille?: number;
  /** Avis à donner : ouvre la popup de notation plutôt qu'une navigation. */
  avis?: { rendezVousId: string; medecinId: string; medecinNom: string };
}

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
  const { avis, chargement: chargementAvis, recharger: rechargerAvis } = useMesAvis();
  const [tout, setTout] = useState(false);
  // Avis en cours de dépôt dans la popup (null = fermée).
  const [avisOuvert, setAvisOuvert] = useState<Action["avis"] | null>(null);

  const chargement = chargementRdvs || chargementConv || chargementAvis;

  // Le médecin a répondu et le patient n'a pas encore lu ; du message le plus
  // récent au plus ancien (`dernierLe` est une date ISO, l'ordre texte suffit).
  const messages = conversations
    .filter((c) => c.nonLus > 0)
    .sort((a, b) => b.dernierLe.localeCompare(a.dernierLe));
  // Consultations honorées dont le patient n'a pas encore déposé d'avis.
  const notes = new Set(avis.map((a) => a.rendezVousId));
  const aNoter = rdvs.filter((r) => r.statut === "honore" && !notes.has(r.id));

  // Une seule liste d'actions, messages d'abord (une réponse attend une
  // réponse), puis les avis à donner. Le plafond « 4 + Voir plus » porte sur
  // l'ensemble, pas sur chaque nature prise à part.
  const actions: Action[] = [
    ...messages.map((c) => ({
      cle: `msg-${c.medecinId}`,
      href: `/patient/messages?medecin=${c.medecinId}`,
      icone: "💬",
      fondIcone: "bg-teal-soft",
      titre: `Réponse de ${c.medecin}`,
      sousTitre: c.dernierMessage,
      pastille: c.nonLus,
    })),
    ...aNoter.map((r) => ({
      cle: `avis-${r.id}`,
      icone: "⭐",
      fondIcone: "bg-amber-soft",
      titre: "Donner votre avis",
      sousTitre: `Consultation avec ${r.medecinNom}`,
      avis: { rendezVousId: r.id, medecinId: r.medecinId, medecinNom: r.medecinNom },
    })),
  ];

  const vide = !chargement && actions.length === 0;
  const visibles = tout ? actions : actions.slice(0, APERCU);
  const reste = actions.length - APERCU;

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
          {visibles.map((a) => {
            const classes =
              "flex items-center gap-3 rounded-xl border border-line px-3 py-[11px] text-left transition-colors hover:bg-bg";
            const corps = (
              <>
                <span
                  className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] text-base ${a.fondIcone}`}
                  aria-hidden
                >
                  {a.icone}
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-[13.5px] font-bold text-blue">{a.titre}</strong>
                  <span className="block truncate text-[12px] text-muted">{a.sousTitre}</span>
                </span>
                {a.pastille ? (
                  <span className="flex-none rounded-full bg-teal px-2 py-[2px] text-[11px] font-bold text-white">
                    {a.pastille}
                  </span>
                ) : (
                  <span className="flex-none text-lg text-muted-soft" aria-hidden>
                    ›
                  </span>
                )}
              </>
            );
            // Avis à donner : ouvre la popup de notation, pas de navigation.
            return a.avis ? (
              <button key={a.cle} type="button" onClick={() => setAvisOuvert(a.avis)} className={classes}>
                {corps}
              </button>
            ) : (
              <Link key={a.cle} href={a.href ?? "#"} className={classes}>
                {corps}
              </Link>
            );
          })}
          {reste > 0 && (
            <button
              type="button"
              onClick={() => setTout((v) => !v)}
              className="mt-1 self-center rounded-[9px] px-3 py-2 text-[13px] font-bold text-teal transition-colors hover:bg-bg"
            >
              {tout ? "Voir moins" : `Voir plus (${reste})`}
            </button>
          )}
        </div>
      )}

      {avisOuvert && (
        <PopupDonnerAvis
          rendezVousId={avisOuvert.rendezVousId}
          medecinId={avisOuvert.medecinId}
          medecinNom={avisOuvert.medecinNom}
          onFermer={() => setAvisOuvert(null)}
          onEnregistre={rechargerAvis}
        />
      )}
    </div>
  );
}
