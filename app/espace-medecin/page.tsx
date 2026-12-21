"use client";

import Link from "next/link";
import { useState } from "react";
import MedecinShell from "@/components/medecin/MedecinShell";
import { capitaliser, formatDateLongue, versISO } from "@/lib/dates";
import { formatNote } from "@/lib/format";
import { confirmerRdvMedecin, useAgenda, useContextePro } from "@/lib/pro";
import DialogueAnnulationRdv from "@/components/pro/DialogueAnnulationRdv";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import InvitationsEtablissement from "@/components/medecin/InvitationsEtablissement";
import PastilleAbsence from "@/components/medecin/PastilleAbsence";
import { useRdvMensuels, useSignauxAbsence } from "@/lib/suivi-absence-donnees";
import { formatPourcent, tauxNoShowMois } from "@/lib/suivi-absence";
import { useConversationsMedecin } from "@/lib/conversations";
import { useTransmissions } from "@/lib/transmissions";
import {
  CarteProchainsRdv,
  CarteATraiter,
  messagesATraiter,
  correspondanceATraiter,
  trierATraiter,
  STATUT_RDV,
} from "@/components/pro/CartesActivite";
import AccesRapide, { type TuileAcces } from "@/components/pro/AccesRapide";
import { Squelette } from "@/components/ui/Squelette";
import { estConfirmable, statutAffiche } from "@/lib/statuts-rdv";

/* Variante de pastille mobile (classes .badge de la maquette) par statut réel
   du rendez-vous — l'agenda du jour montrait « Confirmé » pour tout créneau
   réservé, y compris une demande encore en attente. */
const BADGE_MOBILE: Record<string, string> = {
  en_attente: "wait",
  confirme: "ok",
  present: "now",
  honore: "ok",
  absent: "no",
  expiree: "muted",
  // État déduit d'un rendez-vous passé non tranché (voir statutAffiche).
  a_qualifier: "todo",
};

/* Raccourcis du tableau de bord médecin (même carte que l'espace patient). */
const TUILES_MEDECIN: TuileAcces[] = [
  { href: "/espace-medecin/agenda", icone: "📅", label: "Mon agenda" },
  { href: "/espace-medecin/patients", icone: "👥", label: "Mes patients" },
  { href: "/espace-medecin/disponibilites", icone: "🕐", label: "Mes disponibilités" },
  { href: "/espace-medecin/messages", icone: "💬", label: "Messages" },
];

/*
 * Tableau de bord médecin — reproduit l'écran « medecin » de la maquette web :
 * salutation, 4 cartes de statistiques, demandes à confirmer, agenda du jour.
 * Les demandes sont les vrais rendez-vous « en_attente » ; confirmer/refuser
 * écrit le nouveau statut dans la table `rendez_vous`.
 *
 * Deux ajouts du suivi d'absence (migration 0085) :
 *
 *   • le « Taux de présence » n'est plus écrit en dur (96 %, hérité de la
 *     maquette) : il vient du mois en cours, et c'est l'autre face du taux de
 *     no-show du menu Suivi d'absence — présence = 100 % − no-show, un seul
 *     calcul pour les deux écrans ;
 *
 *   • une demande à confirmer dont le demandeur a déjà manqué des rendez-vous
 *     porte une pastille. Elle INFORME : les boutons confirmer et refuser
 *     restent exactement ce qu'ils étaient, et rien n'est préféré à la place
 *     du praticien.
 */
export default function TableauDeBordMedecin() {
  const { medecin, utilisateur, chargement: chargementContexte } = useContextePro();
  const { creneauxJour, rdvs, recharger, chargement: chargementAgenda } = useAgenda(medecin?.id);
  const { signaux } = useSignauxAbsence(medecin?.id);
  /* La demande qu'on s'apprête à refuser, le temps d'en saisir le motif. */
  const [aRefuser, setARefuser] = useState<{ id: string; sousTitre: string } | null>(null);
  const { mois } = useRdvMensuels(medecin?.id, 2);

  /* « À traiter » = messagerie non lue + correspondance reçue non lue. */
  const { conversations, chargement: chargementMsg } = useConversationsMedecin(0);
  const { transmissions, chargement: chargementCorr } = useTransmissions("recues");
  const aTraiter = trierATraiter([
    ...correspondanceATraiter(transmissions, "/espace-medecin/correspondance?vue=recues"),
    ...messagesATraiter(conversations, "/espace-medecin/messages"),
  ]);

  /* Un seul drapeau pour tout ce qui dépend de l'agenda : tant que le contexte
     (identité du médecin) ou l'agenda du jour n'est pas là, on montre des
     squelettes plutôt que des « 0 » et des messages « aucun rendez-vous » qui
     clignoteraient avant de se démentir. */
  const chargement = chargementContexte || chargementAgenda;

  const medecinConnecte = medecin ?? {
    civilite: "Dr",
    nom: utilisateur?.nom ?? "",
    note: 0,
  };

  const aujourdhui = versISO(new Date());
  const agendaJour = creneauxJour(aujourdhui).filter((c) => c.statut === "reserve");
  /*
   * « Demandes à confirmer » = demandes encore CONFIRMABLES, c'est-à-dire en
   * attente ET dont l'heure n'est pas passée (estConfirmable, source unique).
   * Une demande dont l'heure est passée quitte cette liste : elle n'est plus à
   * confirmer dans le futur, elle est « à qualifier » puis, au-delà de 72 h,
   * clôturée en `expiree` (migration 0101). Avant ce correctif, une demande de
   * 12 h restait affichée « à confirmer » tout l'après-midi, et comptée.
   */
  const demandes = rdvs
    .filter((r) => estConfirmable(r))
    .map((r) => ({
      id: r.id,
      date: r.date,
      heure: r.heure,
      patient: r.beneficiaire,
      detail: r.motif || "Consultation",
      /* La clé de dossier est déjà portée par le rendez-vous d'agenda : le
         signal n'a donc rien à aller chercher patient par patient. */
      cle: r.cle,
    }));

  /*
   * Le taux de présence du mois en cours. « — » tant qu'aucun rendez-vous
   * n'est terminé ce mois-ci : annoncer « 100 % » le 1er du mois serait un
   * compliment que personne n'a mérité, et « 0 % » une alarme fausse.
   */
  const noShowDuMois = tauxNoShowMois(mois[mois.length - 1]);
  const presence = noShowDuMois === null ? "—" : formatPourcent(1 - noShowDuMois);

  /*
   * Confirmer se fait d'un clic ; refuser passe par le motif, comme partout
   * ailleurs — la base l'exige désormais (migration 0096), et un refus sans
   * raison ne dit rien à celui qui rouvrira le dossier.
   */
  async function confirmerDemande(id: string) {
    await confirmerRdvMedecin(id);
    recharger();
  }

  return (
    <MedecinShell>
      {/* ===== Version mobile (écran « medecin » de la maquette mobile) ===== */}
      <div className="md:hidden">
        <EnTeteMobile variante="marque" />
        <div className="greet">
          <b>
            Bonjour,{" "}
            {chargementContexte ? (
              <Squelette style={{ display: "inline-block", width: 130, height: 14, verticalAlign: "middle" }} />
            ) : (
              `${medecinConnecte.civilite} ${medecinConnecte.nom}`
            )}{" "}
            👋
          </b>
          <br />
          <small>
            {capitaliser(formatDateLongue(aujourdhui))} ·{" "}
            {chargement ? "…" : agendaJour.length} rendez-vous aujourd&apos;hui
          </small>
        </div>
        <div className="statcards">
          <div className="sc b1">
            <b>{chargement ? <Squelette className="mx-auto h-[18px] w-8" /> : agendaJour.length}</b>
            <small>RDV aujourd&apos;hui</small>
          </div>
          <div className="sc b2">
            <b>{chargement ? <Squelette className="mx-auto h-[18px] w-8" /> : demandes.length}</b>
            <small>À confirmer</small>
          </div>
          <Link href="/espace-medecin/suivi-absence" className="sc b3">
            <b>{chargement ? <Squelette className="mx-auto h-[18px] w-10" /> : presence}</b>
            <small>Taux de présence</small>
          </Link>
        </div>
        <div className="pad" style={{ paddingTop: 18 }}>
          {/* Une invitation de rattachement attend une réponse : elle passe
              avant l'agenda du jour, sinon elle dort jusqu'à ce que le
              praticien pense à ouvrir « Mon compte ». */}
          <InvitationsEtablissement mobile uniquementEnAttente />
          <div className="section-t" style={{ marginTop: 0 }}>
            Demandes à confirmer
          </div>
          {demandes.map((demande) => (
            <div key={demande.id} className="agitem">
              <div className="t">{demande.heure}</div>
              <div className="who">
                <b>{demande.patient}</b>
                <small>{demande.detail}</small>
                <PastilleAbsence
                  signal={signaux.get(demande.cle)}
                  cle={demande.cle}
                  nom={demande.patient}
                  compact
                />
              </div>
              <div className="mini">
                <button
                  type="button"
                  className="no"
                  aria-label={`Refuser la demande de ${demande.patient}`}
                  onClick={() =>
                    setARefuser({
                      id: demande.id,
                      sousTitre: `${demande.patient} · ${capitaliser(formatDateLongue(demande.date))} à ${demande.heure}`,
                    })
                  }
                >
                  ✕
                </button>
                <button
                  type="button"
                  className="yes"
                  aria-label={`Confirmer la demande de ${demande.patient}`}
                  onClick={() => confirmerDemande(demande.id)}
                >
                  ✓
                </button>
              </div>
            </div>
          ))}
          {chargement ? (
            <>
              <Squelette className="mt-2 h-[52px] rounded-xl" />
              <Squelette className="mt-2 h-[52px] rounded-xl" />
            </>
          ) : demandes.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              Toutes les demandes ont été traitées. 👍
            </p>
          ) : null}

          <div className="section-t">Agenda du jour</div>
          {agendaJour.map((creneau) => {
            // Statut déduit : un créneau passé resté « en attente » se lit
            // « À qualifier », pas « À confirmer » (règle 0101).
            const aff = statutAffiche({
              date: aujourdhui,
              heure: creneau.heure,
              statut: creneau.statutRdv ?? "",
            });
            return (
              <div key={creneau.heure} className="agitem">
                <div className="t">{creneau.heure}</div>
                <div className="who">
                  <b>{creneau.patient}</b>
                  <small>{creneau.motif}</small>
                </div>
                <span
                  className={`badge ${BADGE_MOBILE[aff] ?? "muted"}`}
                  style={{ marginLeft: "auto" }}
                >
                  {STATUT_RDV[aff]?.t ?? "Réservé"}
                </span>
              </div>
            );
          })}
          {chargement ? (
            <>
              <Squelette className="mt-2 h-[52px] rounded-xl" />
              <Squelette className="mt-2 h-[52px] rounded-xl" />
            </>
          ) : agendaJour.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              Aucun rendez-vous aujourd&apos;hui.
            </p>
          ) : null}

          {/* Même carte que le web : jours à onglets, RDV passés repliables,
              lien vers l'agenda. Le composant est en classes Tailwind, il
              s'adapte à la largeur du téléphone sans variante dédiée. */}
          <div className="mt-[18px]">
            <CarteProchainsRdv
              rdvs={rdvs}
              demandesEnAttente={demandes.length}
              lienAgenda="/espace-medecin/agenda"
              chargement={chargement}
              lienFiche={(rdv) =>
                `/espace-medecin/patients/${encodeURIComponent(rdv.cle)}?rdv=${rdv.id}`
              }
            />
          </div>

          <AccesRapide tuiles={TUILES_MEDECIN} className="mt-[14px]" />
        </div>
      </div>

      {/* ===== Version web (inchangée) ===== */}
      <div className="hidden md:block">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">
            Bonjour,{" "}
            {chargementContexte ? (
              <Squelette style={{ display: "inline-block", width: 160, height: 18, verticalAlign: "middle" }} />
            ) : (
              `${medecinConnecte.civilite} ${medecinConnecte.nom}`
            )}{" "}
            👋
          </h2>
          <small className="text-[13px] text-muted">
            {capitaliser(formatDateLongue(aujourdhui))} ·{" "}
            {chargement ? "…" : agendaJour.length} rendez-vous aujourd’hui
          </small>
        </div>
        <div className="flex gap-2">
          <Link
            href="/espace-medecin/nouveau-rdv"
            className="pointer-coarse:py-[13px] rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover"
          >
            + Nouveau RDV
          </Link>
          <Link
            href="/espace-medecin/disponibilites"
            className="pointer-coarse:py-[13px] rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            + Ajouter un créneau
          </Link>
        </div>
      </div>

      {/* Même raison que sur mobile : une réponse est attendue, elle passe
          devant les indicateurs. */}
      <InvitationsEtablissement uniquementEnAttente />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            📅
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-blue">
            {chargement ? <Squelette className="h-[26px] w-10" /> : agendaJour.length}
          </b>
          <small className="text-xs font-semibold text-muted">RDV aujourd’hui</small>
        </div>
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            ⏳
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-amber">
            {chargement ? <Squelette className="h-[26px] w-10" /> : demandes.length}
          </b>
          <small className="text-xs font-semibold text-muted">À confirmer</small>
        </div>
        {/* Cliquable : la question qui suit « combien de présence ? » est
            « qui manque, et pourquoi ? », et elle se traite dans le menu. */}
        <Link
          href="/espace-medecin/suivi-absence"
          className="rounded-2xl border border-line bg-white p-[18px] transition-colors hover:border-teal"
        >
          <span className="text-lg" aria-hidden>
            ✅
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-green">
            {chargement ? <Squelette className="h-[26px] w-12" /> : presence}
          </b>
          <small className="text-xs font-semibold text-muted">Taux de présence</small>
        </Link>
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            ⭐
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-teal">
            {chargementContexte ? <Squelette className="h-[26px] w-12" /> : formatNote(medecinConnecte.note)}
          </b>
          <small className="text-xs font-semibold text-muted">Note moyenne</small>
        </div>
      </div>

      {/* Demandes à confirmer + À traiter, côte à côte */}
      <div className="mb-[18px] grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-5 py-4 text-sm font-extrabold">
          Demandes à confirmer
          <span className="rounded-[20px] bg-amber-soft px-[10px] py-1 text-[11.5px] font-bold text-amber">
            {chargement ? "…" : demandes.length} en attente
          </span>
        </div>
        {demandes.map((demande) => (
          <div
            key={demande.id}
            className="grid grid-cols-[62px_1fr_auto] items-center gap-4 border-b border-line px-5 py-[14px] last:border-b-0"
          >
            <div className="text-sm font-extrabold text-blue">{demande.heure}</div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[13.5px] font-extrabold">{demande.patient}</b>
                <PastilleAbsence
                  signal={signaux.get(demande.cle)}
                  cle={demande.cle}
                  nom={demande.patient}
                />
              </div>
              <small className="text-xs text-muted">{demande.detail}</small>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                    setARefuser({
                      id: demande.id,
                      sousTitre: `${demande.patient} · ${capitaliser(formatDateLongue(demande.date))} à ${demande.heure}`,
                    })
                  }
                aria-label={`Refuser la demande de ${demande.patient}`}
                className="grid h-9 w-9 place-items-center rounded-[10px] bg-red-soft text-[15px] text-red"
              >
                ✕
              </button>
              <button
                type="button"
                onClick={() => confirmerDemande(demande.id)}
                aria-label={`Confirmer la demande de ${demande.patient}`}
                className="grid h-9 w-9 place-items-center rounded-[10px] bg-green-soft text-[15px] text-green"
              >
                ✓
              </button>
            </div>
          </div>
        ))}
        {chargement ? (
          <>
            <div className="border-b border-line px-5 py-[14px]">
              <Squelette className="h-10 rounded-lg" />
            </div>
            <div className="px-5 py-[14px]">
              <Squelette className="h-10 rounded-lg" />
            </div>
          </>
        ) : demandes.length === 0 ? (
          <p className="px-5 py-[14px] text-[13px] text-muted">
            Toutes les demandes ont été traitées. 👍
          </p>
        ) : null}
        </div>
        <CarteATraiter
          items={aTraiter}
          lienMessagerie="/espace-medecin/messages"
          chargement={chargementMsg || chargementCorr}
        />
      </div>

      {/* Agenda du jour */}
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="border-b border-line px-5 py-4 text-sm font-extrabold">Agenda du jour</div>
        {agendaJour.map((creneau) => {
          const aff = statutAffiche({
            date: aujourdhui,
            heure: creneau.heure,
            statut: creneau.statutRdv ?? "",
          });
          return (
            <div
              key={creneau.heure}
              className="grid grid-cols-[62px_1fr_auto] items-center gap-4 border-b border-line px-5 py-[14px] last:border-b-0"
            >
              <div className="text-sm font-extrabold text-blue">{creneau.heure}</div>
              <div>
                <b className="block text-[13.5px] font-extrabold">{creneau.patient}</b>
                <small className="text-xs text-muted">{creneau.motif}</small>
              </div>
              <span
                className={`rounded-lg px-[10px] py-[5px] text-[10.5px] font-extrabold uppercase tracking-[.03em] ${
                  STATUT_RDV[aff]?.c ?? "bg-bg text-muted"
                }`}
              >
                {STATUT_RDV[aff]?.t ?? "Réservé"}
              </span>
            </div>
          );
        })}
        {chargement ? (
          <>
            <div className="border-b border-line px-5 py-[14px]">
              <Squelette className="h-10 rounded-lg" />
            </div>
            <div className="px-5 py-[14px]">
              <Squelette className="h-10 rounded-lg" />
            </div>
          </>
        ) : agendaJour.length === 0 ? (
          <p className="px-5 py-[14px] text-[13px] text-muted">
            Aucun rendez-vous aujourd’hui.
          </p>
        ) : null}
      </div>

      {/* Prochains rendez-vous + Accès rapide, côte à côte */}
      <div className="mt-[18px] grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <CarteProchainsRdv
          rdvs={rdvs}
          demandesEnAttente={demandes.length}
          lienAgenda="/espace-medecin/agenda"
          chargement={chargement}
          lienFiche={(rdv) =>
            `/espace-medecin/patients/${encodeURIComponent(rdv.cle)}?rdv=${rdv.id}`
          }
        />
        <AccesRapide tuiles={TUILES_MEDECIN} />
      </div>
      </div>

      {aRefuser && (
        <DialogueAnnulationRdv
          rdvId={aRefuser.id}
          sousTitre={aRefuser.sousTitre}
          parLePraticien
          onFermer={() => setARefuser(null)}
          apres={recharger}
        />
      )}
    </MedecinShell>
  );
}
