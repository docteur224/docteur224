"use client";

import Link from "next/link";
import { useState } from "react";
import AssistantShell from "@/components/assistant/AssistantShell";
import DialogueAnnulationRdv from "@/components/pro/DialogueAnnulationRdv";
import { capitaliser, formatDateLongue, versISO } from "@/lib/dates";
import { confirmerRdvMedecin, useAgenda, useContextePro } from "@/lib/pro";
import { useConversationsMedecin } from "@/lib/conversations";
import {
  CarteProchainsRdv,
  CarteATraiter,
  messagesATraiter,
  trierATraiter,
  STATUT_RDV,
} from "@/components/pro/CartesActivite";
import AccesRapide, { type TuileAcces } from "@/components/pro/AccesRapide";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import { Squelette } from "@/components/ui/Squelette";
import { estConfirmable, statutAffiche } from "@/lib/statuts-rdv";

/* Raccourcis du tableau de bord assistant(e) (même carte que l'espace patient). */
const TUILES_ASSISTANT: TuileAcces[] = [
  { href: "/espace-assistant/rendez-vous", icone: "📅", label: "Rendez-vous" },
  { href: "/espace-assistant/patients", icone: "👥", label: "Patients" },
  { href: "/espace-assistant/creneaux", icone: "🕐", label: "Créneaux" },
  { href: "/espace-assistant/messages", icone: "💬", label: "Messages" },
];

/*
 * Tableau de bord assistant(e) — reproduit l'écran « asst-dash » de la
 * maquette web : bandeau d'accès limité, statistiques, demandes à
 * confirmer (vrais RDV en_attente, gérés selon la permission), raccourcis.
 */
export default function TableauDeBordAssistant() {
  const { medecin, permissions, utilisateur, chargement: chargementContexte } = useContextePro();
  const { creneauxJour, rdvs, recharger, chargement: chargementAgenda } = useAgenda(medecin?.id);
  const [erreur, setErreur] = useState("");
  /* La demande qu'on s'apprête à refuser, le temps d'en saisir le motif. */
  const [aRefuser, setARefuser] = useState<{ id: string; sousTitre: string } | null>(null);

  const chargement = chargementContexte || chargementAgenda;

  /* « À traiter » assistant : messagerie non lue seule (pas de correspondance,
     réservée au médecin). conversations_medecin() redirige vers le médecin. */
  const { conversations, chargement: chargementMsg } = useConversationsMedecin(0);
  const aTraiter = trierATraiter(messagesATraiter(conversations, "/espace-assistant/messages"));

  /* Tuiles de statistiques : chiffres réels, plus les valeurs en dur héritées
     de la maquette. Messages non lus = total non lu de la messagerie ;
     confirmés = rendez-vous de la semaine en cours effectivement confirmés. */
  const messagesNonLus = conversations.reduce((somme, c) => somme + c.nonLus, 0);
  const jourSemaine = (new Date().getDay() + 6) % 7; // 0 = lundi
  const lundi = new Date();
  lundi.setDate(lundi.getDate() - jourSemaine);
  const dimanche = new Date(lundi);
  dimanche.setDate(lundi.getDate() + 6);
  const debutSemaine = versISO(lundi);
  const finSemaine = versISO(dimanche);
  const confirmesSemaine = rdvs.filter(
    (r) =>
      r.date >= debutSemaine &&
      r.date <= finSemaine &&
      (r.statut === "confirme" || r.statut === "present" || r.statut === "honore")
  ).length;

  const prenomAssistant = utilisateur?.prenom ?? "";
  const nomMedecin = medecin
    ? `${medecin.civilite} ${medecin.prenom.charAt(0)}. ${medecin.nom}`
    : "votre médecin";

  const aujourdhui = versISO(new Date());
  const rdvJour = creneauxJour(aujourdhui).filter((c) => c.statut === "reserve");
  // Demandes encore confirmables : en attente ET heure non passée (source
  // unique estConfirmable). Une demande dont l'heure est passée quitte la
  // liste — « à qualifier » puis clôturée en `expiree` au-delà de 72 h (0101).
  const demandes = rdvs
    .filter((r) => estConfirmable(r))
    .map((r) => ({
      id: r.id,
      date: r.date,
      heure: r.heure,
      patient: r.beneficiaire,
      detail: `Demande pour le ${r.date}${r.motif ? ` · ${r.motif}` : ""}`,
    }));

  /** Confirmer et refuser relèvent de la même permission. */
  function autorise(): boolean {
    if (permissions.confirmerAnnuler) {
      setErreur("");
      return true;
    }
    setErreur(
      "⛔ Action refusée : la permission « Confirmer / annuler les rendez-vous » ne vous a pas été accordée par le médecin."
    );
    return false;
  }

  async function confirmerDemande(id: string) {
    if (!autorise()) return;
    const resultat = await confirmerRdvMedecin(id);
    if (resultat.erreur) return setErreur(resultat.erreur);
    recharger();
  }

  /* Refuser une demande, c'est l'annuler avec un motif, comme chez le
     praticien. Ce bouton appelait la confirmation. */
  function refuserDemande(demande: (typeof demandes)[number]) {
    if (!autorise()) return;
    setARefuser({
      id: demande.id,
      sousTitre: `${demande.patient} · ${capitaliser(formatDateLongue(demande.date))} à ${demande.heure}`,
    });
  }

  return (
    <AssistantShell>
      {/* ===== Version mobile (écran « m-asst-dash » de la maquette mobile) ===== */}
      <div className="md:hidden">
        <EnTeteMobile variante="marque" />
        <div className="appbar">
          <h3 style={{ paddingLeft: 4 }}>
            Bonjour{" "}
            {chargementContexte ? (
              <Squelette style={{ display: "inline-block", width: 90, height: 14, verticalAlign: "middle" }} />
            ) : (
              prenomAssistant
            )}{" "}
            👋
          </h3>
        </div>
        <div className="pad">
          <div className="abannerm">
            <span aria-hidden>🔒</span>
            <div>
              Espace assistant(e) · vous assistez <b>{nomMedecin}</b>. Accès limité aux RDV et à
              la communication.
            </div>
          </div>
          <div className="statcards inpad">
            <div className="sc b1">
              <b>{chargement ? <Squelette className="mx-auto h-[18px] w-8" /> : rdvJour.length}</b>
              <small>RDV aujourd&apos;hui</small>
            </div>
            <div className="sc b2">
              <b>{chargement ? <Squelette className="mx-auto h-[18px] w-8" /> : demandes.length}</b>
              <small>À confirmer</small>
            </div>
            <div className="sc b3">
              <b>{chargementMsg ? <Squelette className="mx-auto h-[18px] w-8" /> : messagesNonLus}</b>
              <small>Messages</small>
            </div>
          </div>
          {erreur && (
            <div className="noteboxm" style={{ marginTop: 12, background: "var(--red-soft)", borderColor: "var(--red-line)", color: "var(--red)" }}>
              <div>{erreur}</div>
            </div>
          )}
          <div className="asa-sectwrap" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h3 className="section-t" style={{ margin: "18px 2px 11px" }}>
              Demandes à confirmer
            </h3>
            {!chargement && demandes.length > 0 && (
              <span className="badgec" style={{ marginLeft: "auto" }}>
                {demandes.length}
              </span>
            )}
          </div>
          {demandes.map((demande) => (
            <div key={demande.id} className="asa-card">
              <div className="asa-top">
                <div className="asa-time">{demande.heure}</div>
                <div className="asa-who">
                  <b>{demande.patient}</b>
                  <span className="motif">{demande.detail}</span>
                </div>
              </div>
              <div className="asa-sep" />
              <div className="asa-acts">
                <button
                  type="button"
                  className={`asa-btn prim${permissions.confirmerAnnuler ? "" : " off"}`}
                  onClick={() => confirmerDemande(demande.id)}
                >
                  ✓ Confirmer
                </button>
                <button
                  type="button"
                  className={`asa-btn bad${permissions.confirmerAnnuler ? "" : " off"}`}
                  onClick={() => refuserDemande(demande)}
                >
                  Refuser
                </button>
              </div>
            </div>
          ))}
          {chargement ? (
            <>
              <Squelette className="h-[108px] rounded-2xl" />
              <Squelette className="mt-[11px] h-[108px] rounded-2xl" />
            </>
          ) : demandes.length === 0 ? (
            <div className="asa-card" style={{ textAlign: "center" }}>
              <p className="muted" style={{ fontSize: 13, padding: "6px 0" }}>
                Toutes les demandes ont été traitées. 👍
              </p>
            </div>
          ) : null}

          <h3 className="section-t" style={{ margin: "22px 2px 11px" }}>
            Prochains rendez-vous
          </h3>
          {rdvJour.slice(0, 4).map((creneau) => (
            <div key={creneau.heure} className="asa-card">
              <div className="asa-top">
                <div className="asa-time">{creneau.heure}</div>
                <div className="asa-who">
                  <b>{creneau.patient}</b>
                  <span className="motif">
                    {creneau.motif} ·{" "}
                    {STATUT_RDV[
                      statutAffiche({
                        date: aujourdhui,
                        heure: creneau.heure,
                        statut: creneau.statutRdv ?? "",
                      })
                    ]?.t ?? "Réservé"}
                  </span>
                </div>
                <Link href="/espace-assistant/rendez-vous" className="asa-go">
                  Gérer
                </Link>
              </div>
            </div>
          ))}
          {chargement ? (
            <>
              <Squelette className="h-[68px] rounded-2xl" />
              <Squelette className="mt-[11px] h-[68px] rounded-2xl" />
            </>
          ) : rdvJour.length === 0 ? (
            <div className="asa-card" style={{ textAlign: "center" }}>
              <p className="muted" style={{ fontSize: 13, padding: "6px 0" }}>
                Aucun rendez-vous aujourd&apos;hui.
              </p>
            </div>
          ) : null}
          <AccesRapide tuiles={TUILES_ASSISTANT} className="mt-[14px]" />
        </div>
      </div>

      {/* ===== Version web (inchangée) ===== */}
      <div className="hidden md:block">
      <div className="mb-5">
        <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">
          Bonjour{" "}
          {chargementContexte ? (
            <Squelette style={{ display: "inline-block", width: 110, height: 18, verticalAlign: "middle" }} />
          ) : (
            prenomAssistant
          )}{" "}
          👋
        </h2>
        <small className="text-[13px] text-muted">
          Espace assistant(e) · vous assistez {nomMedecin}
        </small>
      </div>

      <div className="mb-[18px] flex items-start gap-[9px] rounded-xl border border-teal-line bg-teal-soft px-[14px] py-3 text-[12.5px] font-semibold leading-relaxed text-blue">
        <span aria-hidden>🔒</span>
        <div>
          Vous gérez les <b>rendez-vous</b>, les <b>créneaux</b> et la <b>communication</b> selon
          les permissions accordées par le médecin. Les dossiers médicaux et les revenus ne vous
          sont pas visibles.
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            📅
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-blue">
            {chargement ? <Squelette className="h-[26px] w-10" /> : rdvJour.length}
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
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            💬
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-green">
            {chargementMsg ? <Squelette className="h-[26px] w-10" /> : messagesNonLus}
          </b>
          <small className="text-xs font-semibold text-muted">Messages non lus</small>
        </div>
        <div className="rounded-2xl border border-line bg-white p-[18px]">
          <span className="text-lg" aria-hidden>
            ✅
          </span>
          <b className="mt-2 block text-[26px] font-extrabold tracking-[-0.6px] text-blue">
            {chargement ? <Squelette className="h-[26px] w-10" /> : confirmesSemaine}
          </b>
          <small className="text-xs font-semibold text-muted">Confirmés cette semaine</small>
        </div>
      </div>

      {erreur && (
        <div className="mb-4 rounded-xl border border-red-line bg-red-soft px-[14px] py-3 text-[12.5px] font-bold text-red">
          {erreur}
        </div>
      )}

      {/* Demandes à confirmer + À traiter, côte à côte */}
      <div className="mb-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-line bg-white p-5">
        <h3 className="mb-[14px] text-[15px] font-extrabold">Demandes à confirmer</h3>
        {demandes.map((demande) => (
          <div
            key={demande.id}
            className="mb-[10px] flex flex-wrap items-center gap-3 rounded-xl border border-line p-[13px] last:mb-0"
          >
            <span className="flex-none rounded-[9px] bg-teal-soft px-[11px] py-[9px] text-[13px] font-extrabold text-blue">
              {demande.heure}
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[13.5px]">{demande.patient}</b>
              <small className="text-xs text-muted">{demande.detail}</small>
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                onClick={() => confirmerDemande(demande.id)}
                className={`rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover ${
                  permissions.confirmerAnnuler ? "" : "opacity-50"
                }`}
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => refuserDemande(demande)}
                className={`rounded-[9px] border-[1.5px] border-red-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-red transition-colors hover:bg-red-soft ${
                  permissions.confirmerAnnuler ? "" : "opacity-50"
                }`}
              >
                Refuser
              </button>
            </span>
          </div>
        ))}
        {chargement ? (
          <>
            <Squelette className="mb-[10px] h-[58px] rounded-xl" />
            <Squelette className="h-[58px] rounded-xl" />
          </>
        ) : demandes.length === 0 ? (
          <p className="text-[13px] text-muted">Toutes les demandes ont été traitées. 👍</p>
        ) : null}
      </div>
        <CarteATraiter
          items={aTraiter}
          lienMessagerie="/espace-assistant/messages"
          chargement={chargementMsg}
        />
      </div>

      {/* Prochains rendez-vous + Accès rapide, côte à côte */}
      <div className="mb-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <CarteProchainsRdv
          rdvs={rdvs}
          demandesEnAttente={demandes.length}
          lienAgenda="/espace-assistant/rendez-vous"
          chargement={chargement}
        />
        <AccesRapide tuiles={TUILES_ASSISTANT} />
      </div>
      </div>

      {aRefuser && (
        <DialogueAnnulationRdv
          rdvId={aRefuser.id}
          sousTitre={aRefuser.sousTitre}
          parLePraticien={false}
          onFermer={() => setARefuser(null)}
          apres={recharger}
        />
      )}
    </AssistantShell>
  );
}
