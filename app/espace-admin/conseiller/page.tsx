"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import Pagination, { usePagination } from "@/components/site/Pagination";
import { Squelette } from "@/components/ui/Squelette";
import {
  marquerDemandeConseiller,
  supprimerDemandeConseiller,
  useDemandesConseiller,
  type DemandeConseiller,
  type VueConseiller,
} from "@/lib/admin";

/*
 * « Demandes conseiller » — file des contacts déposés depuis /info-docteur224
 * (formulaire « Échangez avec un conseiller »). Section « Croissance », donc
 * permission `pilotage`. Lecture et écritures passent par /api/admin/conseiller
 * (service_role), la table n'ayant aucune policy.
 *
 * Trois vues : les nouvelles (à traiter), les traitées, ou toutes. Chaque
 * demande se traite (ou se rouvre) et peut se supprimer (spam, doublon).
 */

const VUES: { cle: VueConseiller; label: string }[] = [
  { cle: "nouvelles", label: "Nouvelles" },
  { cle: "traitees", label: "Traitées" },
  { cle: "toutes", label: "Toutes" },
];

function formaterDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DemandesConseillerAdmin() {
  const [vue, setVue] = useState<VueConseiller>("nouvelles");
  const { demandes, nouvelles, chargement, recharger } = useDemandesConseiller(vue);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const pagi = usePagination(demandes, 12);

  async function traiter(d: DemandeConseiller, traite: boolean) {
    setOccupe(d.id);
    setErreur(null);
    const { erreur: e } = await marquerDemandeConseiller(d.id, traite);
    setOccupe(null);
    if (e) return setErreur(e);
    recharger();
  }

  async function supprimer(d: DemandeConseiller) {
    if (!window.confirm(`Supprimer définitivement la demande de ${d.prenom} ${d.nom} ?`)) return;
    setOccupe(d.id);
    setErreur(null);
    const { erreur: e } = await supprimerDemandeConseiller(d.id);
    setOccupe(null);
    if (e) return setErreur(e);
    recharger();
  }

  const bascule = (
    <div role="tablist" aria-label="Filtrer les demandes" className="flex flex-wrap gap-2">
      {VUES.map((v) => (
        <button
          key={v.cle}
          type="button"
          role="tab"
          aria-selected={vue === v.cle}
          onClick={() => setVue(v.cle)}
          className={`rounded-full border-[1.5px] px-[15px] py-[8px] text-[12.5px] font-bold transition-colors ${
            vue === v.cle
              ? "border-teal bg-teal-soft text-blue"
              : "border-line bg-white text-muted hover:bg-bg"
          }`}
        >
          {v.label}
          {v.cle === "nouvelles" && nouvelles > 0 ? ` (${nouvelles})` : ""}
        </button>
      ))}
    </div>
  );

  /* Une carte de demande — même rendu en mobile et en web. */
  function Carte({ d }: { d: DemandeConseiller }) {
    const enCours = occupe === d.id;
    return (
      <article className="rounded-2xl border border-line bg-white p-[15px] md:p-[18px]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-[14.5px] font-extrabold">
                {d.prenom} {d.nom}
              </b>
              {d.traite && (
                <span className="rounded-lg bg-green-soft px-[8px] py-0.5 text-[11px] font-bold text-green">
                  ✓ Traitée
                </span>
              )}
            </div>
            <div className="mt-0.5 text-[12px] text-muted">{formaterDate(d.cree_le)}</div>
          </div>
          <span className="rounded-lg bg-teal-soft px-[9px] py-1 text-[11.5px] font-bold text-blue">
            {d.objet}
          </span>
        </div>

        <div className="mt-3 grid gap-1.5 text-[13px] text-ink sm:grid-cols-2">
          <a href={`mailto:${d.email}`} className="truncate font-semibold text-teal hover:underline">
            ✉️ {d.email}
          </a>
          <a href={`tel:${d.telephone}`} className="font-semibold text-teal hover:underline">
            📞 {d.telephone}
          </a>
          {d.specialite && (
            <div className="text-muted">
              🩺 <span className="text-ink">{d.specialite}</span>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {d.traite ? (
            <button
              type="button"
              disabled={enCours}
              onClick={() => traiter(d, false)}
              className="rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg disabled:opacity-60"
            >
              Rouvrir
            </button>
          ) : (
            <button
              type="button"
              disabled={enCours}
              onClick={() => traiter(d, true)}
              className="rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover disabled:opacity-60"
            >
              Marquer traitée
            </button>
          )}
          <button
            type="button"
            disabled={enCours}
            onClick={() => supprimer(d)}
            className="rounded-[9px] border-[1.5px] border-red-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-red transition-colors hover:bg-red-soft disabled:opacity-60"
          >
            Supprimer
          </button>
        </div>
      </article>
    );
  }

  const liste = (
    <>
      {erreur && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-red-soft px-3 py-2 text-[12.5px] font-semibold text-red"
        >
          {erreur}
        </p>
      )}
      {chargement ? (
        <div className="space-y-3">
          <Squelette className="h-[128px] rounded-2xl" />
          <Squelette className="h-[128px] rounded-2xl" />
          <Squelette className="h-[128px] rounded-2xl" />
        </div>
      ) : demandes.length === 0 ? (
        <div className="rounded-2xl border border-line bg-white px-5 py-12 text-center">
          <span aria-hidden className="text-[30px]">
            📭
          </span>
          <p className="mt-2 text-[13.5px] font-semibold text-ink">
            {vue === "nouvelles"
              ? "Aucune nouvelle demande à traiter."
              : vue === "traitees"
                ? "Aucune demande traitée pour l’instant."
                : "Aucune demande pour l’instant."}
          </p>
          <p className="mt-1 text-[12.5px] text-muted">
            Les demandes envoyées depuis « Échangez avec un conseiller » apparaissent ici.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {pagi.tranche.map((d) => (
              <Carte key={d.id} d={d} />
            ))}
          </div>
          <Pagination
            page={pagi.page}
            pages={pagi.pages}
            total={pagi.total}
            premier={pagi.premier}
            dernier={pagi.dernier}
            onPage={pagi.setPage}
            libelle="demandes"
          />
        </>
      )}
    </>
  );

  return (
    <AdminShell permission="pilotage">
      {/* ===== Mobile ===== */}
      <div className="md:hidden">
        <EnTeteMobile retour="/espace-admin/plus" titre="Demandes conseiller" />
        <div className="pad">
          <div className="mb-3">{bascule}</div>
          {liste}
        </div>
      </div>

      {/* ===== Web ===== */}
      <div className="hidden md:block">
        <div className="mb-4">
          <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">Demandes conseiller</h2>
          <small className="text-[13px] text-muted">
            Les contacts déposés depuis « Échangez avec un conseiller » (page Soignants)
          </small>
        </div>
        <div className="mb-4">{bascule}</div>
        <div className="max-w-[860px]">{liste}</div>
      </div>
    </AdminShell>
  );
}
