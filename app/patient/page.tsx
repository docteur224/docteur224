"use client";

import Link from "next/link";
import PatientShell from "@/components/patient/PatientShell";
import CarteRdv from "@/components/patient/CarteRdv";
import CarrouselProchainsRdv from "@/components/patient/CarrouselProchainsRdv";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import { Squelette } from "@/components/ui/Squelette";
import { estRdvAVenir } from "@/lib/statuts-rdv";
import { useMesRendezVous, useProfilConnecte } from "@/lib/patient";

/*
 * Tableau de bord patient — reproduit l'écran « pat-dash » de la maquette web :
 * salutation, 3 cartes de statistiques, prochain rendez-vous, raccourcis.
 * Les chiffres sont calculés à partir des rendez-vous réels (Supabase).
 */
export default function TableauDeBordPatient() {
  const { profil, chargement: chargementProfil } = useProfilConnecte();
  const { rdvs, chargement: chargementRdvs } = useMesRendezVous();
  const patient = { prenom: profil?.prenom ?? "" };

  // Même frontière que l'écran « Mes rendez-vous » : à venir = encore attendu
  // (en attente / confirmé, heure non passée) ; le reste est passé. Fini le
  // tri sur la seule date, qui comptait un rendez-vous du jour déjà écoulé, ou
  // honoré, parmi les « à venir ».
  const aVenir = rdvs
    .filter((r) => estRdvAVenir(r))
    .sort((a, b) => `${a.date} ${a.heure}`.localeCompare(`${b.date} ${b.heure}`));
  const passes = rdvs.filter((r) => !estRdvAVenir(r));
  // « Médecins consultés » = ceux chez qui une consultation a RÉELLEMENT eu
  // lieu, c'est-à-dire un rendez-vous honoré. On ne compte ni les rendez-vous
  // à venir, ni ceux non honorés, ni les annulés — sinon le chiffre annonce
  // des consultations qui n'ont pas eu lieu.
  const medecinsConsultes = new Set(
    rdvs.filter((r) => r.statut === "honore").map((r) => r.medecinId)
  ).size;
  const prochain = aVenir[0];

  return (
    <PatientShell>
      {/* ===== Version mobile (présentation maquette mobile) ===== */}
      <div className="md:hidden">
        <EnTeteMobile variante="marque" recherche />
        <div className="greet">
          <b>
            Bonjour,{" "}
            {chargementProfil ? (
              <Squelette style={{ display: "inline-block", width: 90, height: 14, verticalAlign: "middle" }} />
            ) : (
              patient.prenom
            )}{" "}
            👋
          </b>
          <br />
          <small>Voici un aperçu de vos rendez-vous</small>
        </div>
        <div className="statcards">
          <div className="sc b1">
            <b>{chargementRdvs ? <Squelette className="mx-auto h-[18px] w-8" /> : aVenir.length}</b>
            <small>RDV à venir</small>
          </div>
          <div className="sc b3">
            <b>{chargementRdvs ? <Squelette className="mx-auto h-[18px] w-8" /> : passes.length}</b>
            <small>RDV passés</small>
          </div>
          <div className="sc b2">
            <b>{chargementRdvs ? <Squelette className="mx-auto h-[18px] w-8" /> : medecinsConsultes}</b>
            <small>Médecins consultés</small>
          </div>
        </div>
        <div className="pad" style={{ paddingTop: 18 }}>
          <div className="rdv-entete">
            <div className="section-t" style={{ margin: 0 }}>
              Prochains rendez-vous
            </div>
            <Link href="/mes-rendez-vous" className="rdv-lien">
              Mes RDV
            </Link>
          </div>
          {chargementRdvs ? (
            <Squelette className="h-[150px] rounded-2xl" />
          ) : aVenir.length > 0 ? (
            <CarrouselProchainsRdv rdvs={aVenir} />
          ) : (
            <p className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>
              Aucun rendez-vous à venir. Lancez une recherche pour réserver votre premier
              rendez-vous — la réservation est gratuite.
            </p>
          )}
          <div className="section-t">Raccourcis</div>
          <div className="menu">
            <Link href="/resultats" className="mrow">
              <span className="mi" aria-hidden>
                🔍
              </span>
              <span>
                <b>Trouver un médecin</b>
              </span>
              <span className="ch" aria-hidden>
                ›
              </span>
            </Link>
            <Link href="/mes-rendez-vous" className="mrow">
              <span className="mi" aria-hidden>
                📅
              </span>
              <span>
                <b>Mes rendez-vous</b>
              </span>
              <span className="ch" aria-hidden>
                ›
              </span>
            </Link>
            <Link href="/patient/proches" className="mrow">
              <span className="mi" aria-hidden>
                👨‍👩‍👧
              </span>
              <span>
                <b>Mes proches</b>
              </span>
              <span className="ch" aria-hidden>
                ›
              </span>
            </Link>
            <Link href="/patient/favoris" className="mrow">
              <span className="mi" aria-hidden>
                ♥
              </span>
              <span>
                <b>Mes favoris</b>
              </span>
              <span className="ch" aria-hidden>
                ›
              </span>
            </Link>
            <Link href="/patient/documents" className="mrow">
              <span className="mi" aria-hidden>
                📄
              </span>
              <span>
                <b>Mes documents</b>
              </span>
              <span className="ch" aria-hidden>
                ›
              </span>
            </Link>
          </div>
        </div>
      </div>

      {/* ===== Version web (inchangée) ===== */}
      <div className="hidden md:block">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">
            Bonjour,{" "}
            {chargementProfil ? (
              <Squelette style={{ display: "inline-block", width: 120, height: 18, verticalAlign: "middle" }} />
            ) : (
              patient.prenom
            )}{" "}
            👋
          </h2>
          <small className="text-[13px] text-muted">Voici un aperçu de vos rendez-vous</small>
        </div>
        <Link
          href="/resultats"
          className="pointer-coarse:py-[13px] rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover"
        >
          + Nouveau rendez-vous
        </Link>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            📅
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-blue">
            {chargementRdvs ? <Squelette className="h-[26px] w-10" /> : aVenir.length}
          </b>
          <small className="text-xs font-semibold text-muted">RDV à venir</small>
        </div>
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            ✅
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-green">
            {chargementRdvs ? <Squelette className="h-[26px] w-10" /> : passes.length}
          </b>
          <small className="text-xs font-semibold text-muted">RDV passés</small>
        </div>
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            👨‍⚕️
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-teal">
            {chargementRdvs ? <Squelette className="h-[26px] w-10" /> : medecinsConsultes}
          </b>
          <small className="text-xs font-semibold text-muted">Médecins consultés</small>
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-line bg-white p-5">
        <h3 className="mb-[14px] text-[15px] font-extrabold">Votre prochain rendez-vous</h3>
        {chargementRdvs ? (
          <Squelette className="h-[108px] rounded-2xl" />
        ) : prochain ? (
          <div className="[&>div]:mb-0">
            <CarteRdv rdv={prochain} />
          </div>
        ) : (
          <p className="text-[13px] leading-relaxed text-muted">
            Aucun rendez-vous à venir. Lancez une recherche pour réserver votre premier
            rendez-vous — la réservation est gratuite.
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-white p-5">
        <h3 className="mb-[14px] text-[15px] font-extrabold">Raccourcis</h3>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/resultats"
            className="pointer-coarse:py-3 rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            🔍 Trouver un médecin
          </Link>
          <Link
            href="/mes-rendez-vous"
            className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            📅 Mes rendez-vous
          </Link>
          <Link
            href="/patient/proches"
            className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            👨‍👩‍👧 Mes proches
          </Link>
          <Link
            href="/patient/favoris"
            className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            ♥ Mes favoris
          </Link>
          <Link
            href="/patient/documents"
            className="rounded-[11px] border-[1.5px] border-line bg-white px-[18px] py-[11px] text-[13.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            📄 Mes documents
          </Link>
        </div>
      </div>
      </div>
    </PatientShell>
  );
}
