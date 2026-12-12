"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import PatientShell from "@/components/patient/PatientShell";
import CarteRdv from "@/components/patient/CarteRdv";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import Pagination, { usePagination } from "@/components/site/Pagination";
import { estRdvAVenir } from "@/lib/statuts-rdv";
import { Squelette } from "@/components/ui/Squelette";
import {
  annulerRendezVous,
  useMesRendezVous,
  type RendezVousPatient,
} from "@/lib/patient";

/*
 * Mes rendez-vous — reproduit l'écran « mesrdv » de la maquette web :
 * onglets « À venir / Passés », cartes de rendez-vous avec Modifier / Annuler.
 * Lecture et annulation réelles dans la table `rendez_vous` (RLS : le patient
 * ne voit que ses rendez-vous et ceux de ses proches).
 */
export default function MesRendezVous() {
  // `useSearchParams` impose une frontière Suspense en rendu statique.
  return (
    <Suspense fallback={null}>
      <Contenu />
    </Suspense>
  );
}

function Contenu() {
  const parametres = useSearchParams();
  const { rdvs, recharger, chargement } = useMesRendezVous();
  // Onglet initial piloté par l'URL (?onglet=passes) : les cartes de stats de
  // l'accueil ouvrent directement le bon onglet. Valeur par défaut = « à venir ».
  const [onglet, setOnglet] = useState<"avenir" | "passes">(
    parametres.get("onglet") === "passes" ? "passes" : "avenir"
  );

  // « À venir » = encore attendu (en attente ou confirmé, heure non passée) ;
  // « Passés » = tout le reste (honoré, non honoré, présent, annulé, ou passé
  // non tranché). La frontière vient de `estRdvAVenir` (lib/statuts-rdv), la
  // même que les verrous de la base — fini le tri sur la seule date, qui
  // laissait un rendez-vous d'aujourd'hui déjà écoulé, ou honoré, dans
  // « À venir ».
  const cle = (r: RendezVousPatient) => `${r.date} ${r.heure}`;
  const aVenir = rdvs
    .filter((r) => estRdvAVenir(r))
    .sort((a, b) => cle(a).localeCompare(cle(b)));
  const passes = rdvs
    .filter((r) => !estRdvAVenir(r))
    .sort((a, b) => cle(b).localeCompare(cle(a)));
  const liste = onglet === "avenir" ? aVenir : passes;
  const p = usePagination(liste, 10);

  async function annuler(id: string) {
    if (window.confirm("Voulez-vous vraiment annuler ce rendez-vous ?")) {
      await annulerRendezVous(id);
      recharger();
    }
  }

  return (
    <PatientShell>
      {/* ===== En-tête mobile (écran « mesrdv » de la maquette mobile) ===== */}
      <div className="md:hidden">
        <EnTeteMobile retour="/" titre="Mes rendez-vous" recherche />
        <div className="tabsm">
          <button
            type="button"
            className={`tabm${onglet === "avenir" ? " on" : ""}`}
            onClick={() => { setOnglet("avenir"); p.setPage(0); }}
          >
            À venir ({chargement ? "…" : aVenir.length})
          </button>
          <button
            type="button"
            className={`tabm${onglet === "passes" ? " on" : ""}`}
            onClick={() => { setOnglet("passes"); p.setPage(0); }}
          >
            Passés ({chargement ? "…" : passes.length})
          </button>
        </div>
      </div>

      {/* ===== En-tête web (inchangé) ===== */}
      <div className="hidden md:block">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">Mes rendez-vous</h2>
          <small className="text-[13px] text-muted">
            Gérez vos rendez-vous à venir et passés
          </small>
        </div>
        <Link
          href="/resultats"
          className="pointer-coarse:py-[13px] ui-btn rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white hover:bg-[#2790bc]"
        >
          + Nouveau rendez-vous
        </Link>
      </div>

      <div className="mb-[18px] inline-flex gap-[5px] rounded-xl border border-line bg-white p-[5px]">
        <button
          type="button"
          onClick={() => { setOnglet("avenir"); p.setPage(0); }}
          className={`rounded-lg px-[18px] py-[9px] text-[13px] font-bold ${
            onglet === "avenir" ? "bg-blue text-white" : "text-muted"
          }`}
        >
          À venir ({chargement ? "…" : aVenir.length})
        </button>
        <button
          type="button"
          onClick={() => { setOnglet("passes"); p.setPage(0); }}
          className={`rounded-lg px-[18px] py-[9px] text-[13px] font-bold ${
            onglet === "passes" ? "bg-blue text-white" : "text-muted"
          }`}
        >
          Passés ({chargement ? "…" : passes.length})
        </button>
      </div>
      </div>

      <div className="pad pt-4 md:pt-0">
        {chargement ? (
          <>
            <Squelette className="mb-3 h-[118px] rounded-2xl" />
            <Squelette className="mb-3 h-[118px] rounded-2xl" />
            <Squelette className="mb-3 h-[118px] rounded-2xl" />
          </>
        ) : (
          <>
            {p.tranche.map((rdv) => (
              <CarteRdv key={rdv.id} rdv={rdv} onAnnuler={onglet === "avenir" ? annuler : undefined} />
            ))}
            <Pagination
              page={p.page}
              pages={p.pages}
              total={p.total}
              premier={p.premier}
              dernier={p.dernier}
              onPage={p.setPage}
              libelle="rendez-vous"
            />
          </>
        )}

        {!chargement && liste.length === 0 && (
          <div className="rounded-2xl border border-line bg-white p-8 text-center">
            <div className="text-3xl" aria-hidden>
              📅
            </div>
            <b className="mt-3 block text-base font-extrabold">
              {onglet === "avenir" ? "Aucun rendez-vous à venir" : "Aucun rendez-vous passé"}
            </b>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Réservez un rendez-vous depuis la recherche : il apparaîtra ici. La réservation est
              gratuite, la consultation se règle sur place.
            </p>
            <Link
              href="/resultats"
              className="pointer-coarse:py-3 ui-btn mt-4 inline-block rounded-[11px] bg-teal px-[18px] py-[11px] text-[13.5px] font-bold text-white hover:bg-[#2790bc]"
            >
              🔍 Trouver un médecin
            </Link>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
