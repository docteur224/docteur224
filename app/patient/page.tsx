"use client";

import Link from "next/link";
import PatientShell from "@/components/patient/PatientShell";
import CarteRdv from "@/components/patient/CarteRdv";
import CarrouselProchainsRdv from "@/components/patient/CarrouselProchainsRdv";
import BlocAFaire from "@/components/patient/BlocAFaire";
import BlocDerniersDocuments from "@/components/patient/BlocDerniersDocuments";
import MesSoignants from "@/components/mobile/MesSoignants";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import { Squelette } from "@/components/ui/Squelette";
import { estRdvAVenir } from "@/lib/statuts-rdv";
import { useMesRendezVous, useProfilConnecte } from "@/lib/patient";
import { formatDateCourte } from "@/lib/dates";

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
  // Le rendez-vous passé le plus récent, pour la ligne de contexte du KPI.
  const dernierPasse = [...passes].sort((a, b) =>
    `${b.date} ${b.heure}`.localeCompare(`${a.date} ${a.heure}`)
  )[0];
  const nbHonores = rdvs.filter((r) => r.statut === "honore").length;
  // « 11:30:00 » → « 11h30 » pour les lignes de contexte.
  const hhmm = (h: string) => h.slice(0, 5).replace(":", "h");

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
          <Link href="/mes-rendez-vous" className="sc b1">
            <span className="mi" aria-hidden>📅</span>
            <b>{chargementRdvs ? <Squelette className="mx-auto h-[18px] w-8" /> : aVenir.length}</b>
            <small>RDV à venir</small>
          </Link>
          <Link href="/mes-rendez-vous?onglet=passes" className="sc b3">
            <span className="mi" aria-hidden>✅</span>
            <b>{chargementRdvs ? <Squelette className="mx-auto h-[18px] w-8" /> : passes.length}</b>
            <small>RDV passés</small>
          </Link>
          <a href="#mes-soignants" className="sc b2">
            <span className="mi" aria-hidden>👨‍⚕️</span>
            <b>{chargementRdvs ? <Squelette className="mx-auto h-[18px] w-8" /> : medecinsConsultes}</b>
            <small>Médecins consultés</small>
          </a>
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
          <div className="mt-4">
            <BlocAFaire rdvs={rdvs} chargementRdvs={chargementRdvs} />
          </div>
          <div id="mes-soignants" style={{ scrollMarginTop: 72 }}>
            <MesSoignants />
          </div>
          <div className="mt-4">
            <BlocDerniersDocuments />
          </div>
          <div className="section-t">Accès rapide</div>
          <div className="rqgrid">
            <Link href="/resultats" className="rqcard">
              <span className="mi" aria-hidden>
                🔍
              </span>
              <b>Trouver un médecin</b>
            </Link>
            <Link href="/mes-rendez-vous" className="rqcard">
              <span className="mi" aria-hidden>
                📅
              </span>
              <b>Mes rendez-vous</b>
            </Link>
            <Link href="/patient/proches" className="rqcard">
              <span className="mi" aria-hidden>
                👨‍👩‍👧
              </span>
              <b>Mes proches</b>
            </Link>
            <Link href="/patient/favoris" className="rqcard">
              <span className="mi" aria-hidden>
                ♥
              </span>
              <b>Mes favoris</b>
            </Link>
            <Link href="/patient/documents" className="rqcard">
              <span className="mi" aria-hidden>
                📄
              </span>
              <b>Mes documents</b>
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
        {/* KPI « Rendez-vous à venir » : chiffre + prochain RDV en contexte. */}
        <Link
          href="/mes-rendez-vous"
          className="group flex flex-col rounded-2xl border border-line bg-white p-[18px] transition-colors hover:bg-bg"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-[11px] bg-teal-soft text-base" aria-hidden>
              📅
            </span>
            <span className="flex-1 text-[13px] font-bold leading-tight text-blue">Rendez-vous à venir</span>
            <span className="text-lg text-muted-soft transition-transform group-hover:translate-x-0.5" aria-hidden>
              →
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <b className="text-[28px] font-extrabold leading-none tracking-[-0.6px] text-blue">
              {chargementRdvs ? <Squelette className="h-[26px] w-10" /> : aVenir.length}
            </b>
            <span className="text-[12.5px] font-semibold text-muted">à venir</span>
          </div>
          <p className="mt-2 truncate text-[12px] text-muted">
            {chargementRdvs
              ? " "
              : prochain
                ? `Prochain : ${formatDateCourte(prochain.date)} · ${hhmm(prochain.heure)} — ${prochain.medecinNom}`
                : "Aucun rendez-vous à venir"}
          </p>
        </Link>

        {/* KPI « Rendez-vous passés » : chiffre + dernier RDV en contexte. */}
        <Link
          href="/mes-rendez-vous?onglet=passes"
          className="group flex flex-col rounded-2xl border border-line bg-white p-[18px] transition-colors hover:bg-bg"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-[11px] bg-green-soft text-base" aria-hidden>
              ✅
            </span>
            <span className="flex-1 text-[13px] font-bold leading-tight text-blue">Rendez-vous passés</span>
            <span className="text-lg text-muted-soft transition-transform group-hover:translate-x-0.5" aria-hidden>
              →
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <b className="text-[28px] font-extrabold leading-none tracking-[-0.6px] text-green">
              {chargementRdvs ? <Squelette className="h-[26px] w-10" /> : passes.length}
            </b>
            <span className="text-[12.5px] font-semibold text-muted">au total</span>
          </div>
          <p className="mt-2 truncate text-[12px] text-muted">
            {chargementRdvs
              ? " "
              : dernierPasse
                ? `Dernier : ${formatDateCourte(dernierPasse.date)} — ${dernierPasse.medecinNom}`
                : "Aucun rendez-vous passé"}
          </p>
        </Link>

        {/* KPI « Médecins consultés » : chiffre + nb de consultations honorées. */}
        <a
          href="#mes-soignants-web"
          className="group flex flex-col rounded-2xl border border-line bg-white p-[18px] transition-colors hover:bg-bg"
        >
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-[11px] bg-teal-soft text-base" aria-hidden>
              👨‍⚕️
            </span>
            <span className="flex-1 text-[13px] font-bold leading-tight text-blue">Médecins consultés</span>
            <span className="text-lg text-muted-soft transition-transform group-hover:translate-x-0.5" aria-hidden>
              →
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <b className="text-[28px] font-extrabold leading-none tracking-[-0.6px] text-teal">
              {chargementRdvs ? <Squelette className="h-[26px] w-10" /> : medecinsConsultes}
            </b>
            <span className="text-[12.5px] font-semibold text-muted">
              {medecinsConsultes > 1 ? "praticiens" : "praticien"}
            </span>
          </div>
          <p className="mt-2 truncate text-[12px] text-muted">
            {chargementRdvs
              ? " "
              : nbHonores > 0
                ? `${nbHonores} consultation${nbHonores > 1 ? "s" : ""} honorée${nbHonores > 1 ? "s" : ""}`
                : "Aucune consultation honorée"}
          </p>
        </a>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {/* ----- Colonne gauche : prochain RDV, puis la liste des RDV à venir ----- */}
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-line bg-white p-5">
            <h3 className="mb-[14px] text-[15px] font-extrabold">Votre prochain rendez-vous</h3>
            {chargementRdvs ? (
              <Squelette className="h-[108px] rounded-2xl" />
            ) : prochain ? (
              <div className="[&>div]:mb-0">
                <CarteRdv rdv={prochain} />
              </div>
            ) : (
              <div className="py-2 text-center">
                <p className="text-[14px] font-bold text-blue">Aucun rendez-vous à venir</p>
                <p className="mt-1 text-[13px] text-muted">
                  Trouvez un médecin et réservez en quelques clics.
                </p>
                <Link
                  href="/resultats"
                  className="mt-3 inline-block rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover"
                >
                  Prendre un rendez-vous
                </Link>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-white p-5">
            <div className="mb-[14px] flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-extrabold">Mes rendez-vous à venir</h3>
              <Link href="/mes-rendez-vous" className="text-[13px] font-bold text-teal hover:underline">
                Tout voir
              </Link>
            </div>
            {chargementRdvs ? (
              <Squelette className="h-[80px] rounded-2xl" />
            ) : aVenir.length === 0 ? (
              <p className="py-1 text-[13px] text-muted">Aucun rendez-vous à venir.</p>
            ) : (
              <div className="flex flex-col gap-3 [&>div]:mb-0">
                {aVenir.slice(0, 4).map((rdv) => (
                  <CarteRdv key={rdv.id} rdv={rdv} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ----- Colonne droite : à faire, accès rapide, derniers documents ----- */}
        <div className="flex flex-col gap-4">
          <BlocAFaire rdvs={rdvs} chargementRdvs={chargementRdvs} />

          <div className="rounded-2xl border border-line bg-white p-5">
            <h3 className="mb-[14px] text-[15px] font-extrabold">Accès rapide</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Link
                href="/resultats"
                className="flex flex-col items-center gap-[10px] rounded-2xl border-[1.5px] border-line bg-white p-4 text-center transition-colors hover:bg-bg"
              >
                <span className="grid h-12 w-12 place-items-center rounded-[13px] bg-teal-soft text-xl" aria-hidden>
                  🔍
                </span>
                <b className="text-[12.5px] font-extrabold leading-tight text-blue">Trouver un médecin</b>
              </Link>
              <Link
                href="/mes-rendez-vous"
                className="flex flex-col items-center gap-[10px] rounded-2xl border-[1.5px] border-line bg-white p-4 text-center transition-colors hover:bg-bg"
              >
                <span className="grid h-12 w-12 place-items-center rounded-[13px] bg-teal-soft text-xl" aria-hidden>
                  📅
                </span>
                <b className="text-[12.5px] font-extrabold leading-tight text-blue">Mes rendez-vous</b>
              </Link>
              <Link
                href="/patient/proches"
                className="flex flex-col items-center gap-[10px] rounded-2xl border-[1.5px] border-line bg-white p-4 text-center transition-colors hover:bg-bg"
              >
                <span className="grid h-12 w-12 place-items-center rounded-[13px] bg-teal-soft text-xl" aria-hidden>
                  👨‍👩‍👧
                </span>
                <b className="text-[12.5px] font-extrabold leading-tight text-blue">Mes proches</b>
              </Link>
              <Link
                href="/patient/favoris"
                className="flex flex-col items-center gap-[10px] rounded-2xl border-[1.5px] border-line bg-white p-4 text-center transition-colors hover:bg-bg"
              >
                <span className="grid h-12 w-12 place-items-center rounded-[13px] bg-teal-soft text-xl" aria-hidden>
                  ♥
                </span>
                <b className="text-[12.5px] font-extrabold leading-tight text-blue">Mes favoris</b>
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div id="mes-soignants-web" className="scroll-mt-20">
          <MesSoignants variante="carte" />
        </div>
        <BlocDerniersDocuments />
      </div>
      </div>
    </PatientShell>
  );
}
