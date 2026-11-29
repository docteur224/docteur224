"use client";

import Link from "next/link";
import { useState } from "react";
import AssistantShell from "@/components/assistant/AssistantShell";
import { capitaliser, depuisISO, formatDateLongue, versISO } from "@/lib/dates";
import {
  confirmerRdvMedecin,
  marquerAbsentRdv,
  qualifierRdv,
  reprogrammerRdv,
  useAgenda,
  useContextePro,
  type CreneauAgenda,
} from "@/lib/pro";
import {
  classeStatut,
  estConfirmable,
  estCorrigeable,
  estMarquablePresent,
  libelleStatut,
  rdvPasse,
  statutAffiche,
} from "@/lib/statuts-rdv";
import DialogueAnnulationRdv from "@/components/pro/DialogueAnnulationRdv";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import { Squelette } from "@/components/ui/Squelette";

/*
 * Rendez-vous (assistant(e)) — reproduit l'écran « asst-agenda » de la
 * maquette web : liste du jour avec Reprogrammer / Annuler.
 * Les permissions viennent de la table `assistants` ; la RLS refuse
 * réellement l'écriture si une permission est retirée par le médecin.
 */
export default function RendezVousAssistant() {
  const { medecin, permissions, chargement: chargementContexte } = useContextePro();
  const { creneauxJour, recharger, chargement: chargementAgenda } = useAgenda(medecin?.id);
  const chargement = chargementContexte || chargementAgenda;
  const [dateISO, setDateISO] = useState(() => versISO(new Date()));
  const [erreur, setErreur] = useState("");
  const [enReprogrammation, setEnReprogrammation] = useState<string | null>(null);
  const [corrige, setCorrige] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  /* Annulation en cours de saisie : l'heure du rendez-vous visé. */
  const [annulation, setAnnulation] = useState<string | null>(null);

  const creneaux = creneauxJour(dateISO);
  const rdvJour = creneaux.filter((c) => c.statut === "reserve");
  const creneauxLibres = creneaux.filter((c) => c.statut === "ouvert");

  function decaler(jours: number) {
    const d = depuisISO(dateISO);
    d.setDate(d.getDate() + jours);
    setDateISO(versISO(d));
    setEnReprogrammation(null);
  }

  /*
   * Annuler demande désormais un motif, comme dans l'agenda du praticien et
   * au centre d'appel. Un « Annuler ce rendez-vous ? » sans explication ne
   * laissait rien au dossier : une semaine plus tard, personne ne savait si
   * le patient s'était décommandé ou si c'était une erreur de saisie.
   */
  function ouvrirAnnulation(heure: string) {
    if (!permissions.confirmerAnnuler) {
      setErreur(
        "⛔ Action refusée : la permission « Confirmer / annuler les rendez-vous » ne vous a pas été accordée par le médecin."
      );
      return;
    }
    if (!rdvJour.find((c) => c.heure === heure)?.rdvId) return;
    setErreur("");
    setAnnulation(heure);
  }

  /*
   * Confirmer : l'écran l'annonçait en tête (« Vous confirmez, annulez ou
   * reprogrammez ») sans jamais l'offrir. On passe par `confirmerRdvMedecin`
   * et non par une simple écriture du statut : c'est elle qui prévient le
   * patient par SMS et courriel, ce que le navigateur ne peut pas faire.
   */
  async function confirmer(heure: string) {
    if (occupe) return;
    if (!permissions.confirmerAnnuler) {
      setErreur(
        "⛔ Action refusée : la permission « Confirmer / annuler les rendez-vous » ne vous a pas été accordée par le médecin."
      );
      return;
    }
    const id = rdvJour.find((c) => c.heure === heure)?.rdvId;
    if (!id) return;
    setOccupe(true);
    const resultat = await confirmerRdvMedecin(id);
    setOccupe(false);
    setErreur(resultat.erreur ?? "");
    if (!resultat.erreur) recharger();
  }

  async function reprogrammer(heureActuelle: string, nouvelleHeure: string) {
    const id = rdvJour.find((c) => c.heure === heureActuelle)?.rdvId;
    if (!id) return;
    const resultat = await reprogrammerRdv(id, dateISO, nouvelleHeure);
    setErreur(resultat.erreur ?? "");
    if (!resultat.erreur) {
      setEnReprogrammation(null);
      recharger();
    }
  }

  /*
   * Présence : présent / honoré / non honoré, et la correction d'une erreur.
   * Même permission que confirmer/annuler — c'est le secrétariat qui tient
   * l'agenda. La RLS et la fonction `qualifier_rdv` restent seules juges ; ce
   * garde-fou ne fait qu'éviter d'afficher une action qui serait refusée.
   */
  async function presence(
    heure: string,
    action: (id: string) => Promise<{ erreur?: string }>
  ) {
    if (occupe) return;
    if (!permissions.confirmerAnnuler) {
      setErreur(
        "⛔ Action refusée : la permission « Confirmer / annuler les rendez-vous » ne vous a pas été accordée par le médecin."
      );
      return;
    }
    const id = rdvJour.find((c) => c.heure === heure)?.rdvId;
    if (!id) return;
    setOccupe(true);
    const res = await action(id);
    setOccupe(false);
    setErreur(res.erreur ?? "");
    if (!res.erreur) {
      setCorrige(null);
      recharger();
    }
  }

  function ouvrirReprogrammation(heure: string) {
    if (!permissions.reprogrammer) {
      setErreur(
        "⛔ Action refusée : la permission « Reprogrammer un rendez-vous » ne vous a pas été accordée par le médecin."
      );
      return;
    }
    setErreur("");
    setEnReprogrammation(enReprogrammation === heure ? null : heure);
  }

  const peutCreer = permissions.creerRdv;

  return (
    <AssistantShell>
      {/* ===== Version mobile (écran « m-asst-agenda » de la maquette mobile) ===== */}
      <div className="md:hidden">
        <EnTeteMobile variante="marque" />
        <div className="appbar">
          <div>
            <h3 style={{ paddingLeft: 4 }}>Rendez-vous</h3>
            <div className="sub" style={{ paddingLeft: 4 }}>
              {capitaliser(formatDateLongue(dateISO))}
            </div>
          </div>
          {peutCreer ? (
            <Link href="/espace-assistant/nouveau-rdv" className="btnm" style={{ marginLeft: "auto" }}>
              + RDV
            </Link>
          ) : (
            <span
              className="btnm"
              style={{ marginLeft: "auto", opacity: 0.5 }}
              title="Permission « Créer un rendez-vous pour un patient » non accordée"
            >
              + RDV 🔒
            </span>
          )}
        </div>
        <div className="pad" style={{ paddingTop: 8 }}>
          <div className="asa-datenav">
            <button type="button" className="side" onClick={() => decaler(-1)} aria-label="Jour précédent">
              ‹
            </button>
            <button type="button" className="mid" onClick={() => setDateISO(versISO(new Date()))}>
              Aujourd&apos;hui
            </button>
            <button type="button" className="side" onClick={() => decaler(1)} aria-label="Jour suivant">
              ›
            </button>
          </div>
          <div className="abannerm">
            <span aria-hidden>🔒</span>
            <div>
              Vous confirmez, annulez ou reprogrammez les RDV. Le dossier médical reste réservé au
              médecin.
            </div>
          </div>
          {erreur && (
            <div className="noteboxm" style={{ marginBottom: 12, background: "var(--red-soft)", borderColor: "var(--red-line)", color: "var(--red)" }}>
              <div>{erreur}</div>
            </div>
          )}
          {rdvJour.map((creneau) => {
            const reel = true;
            const etatAffiche = statutAffiche({
              date: dateISO,
              heure: creneau.heure,
              statut: creneau.statutRdv ?? "",
            });
            return (
              <div key={creneau.heure}>
                <div className="asa-card">
                  <div className="asa-top">
                    <div className="asa-time">{creneau.heure}</div>
                    <div className="asa-who">
                      <b>{creneau.patient}</b>
                      {creneau.motif && <span className="motif">{creneau.motif}</span>}
                      <span className={`asa-statut ${classeStatut(etatAffiche)}`}>
                        {libelleStatut(etatAffiche)}
                      </span>
                    </div>
                  </div>
                  <div className="asa-sep" />
                  <div className="asa-acts">
                    <ActionsPresence
                      dateISO={dateISO}
                      creneau={creneau}
                      variante="mobile"
                      occupe={occupe}
                      corrige={corrige === creneau.heure}
                      onToggleCorrige={() =>
                        setCorrige(corrige === creneau.heure ? null : creneau.heure)
                      }
                      onPresent={(c) => presence(creneau.heure, (id) => qualifierRdv(id, "present", c))}
                      onHonore={(c) => presence(creneau.heure, (id) => qualifierRdv(id, "honore", c))}
                      onAbsent={(c) => presence(creneau.heure, (id) => marquerAbsentRdv(id, { correction: c }))}
                    />
                    {estConfirmable({
                      date: dateISO,
                      heure: creneau.heure,
                      statut: creneau.statutRdv ?? "",
                    }) && (
                      <button
                        type="button"
                        className={`asa-btn prim${reel && permissions.confirmerAnnuler ? "" : " off"}`}
                        disabled={!reel || occupe}
                        onClick={() => confirmer(creneau.heure)}
                      >
                        ✓ Confirmer
                      </button>
                    )}
                    <button
                      type="button"
                      className={`asa-btn ghost${reel && permissions.reprogrammer ? "" : " off"}`}
                      disabled={!reel}
                      onClick={() => ouvrirReprogrammation(creneau.heure)}
                    >
                      Décaler
                    </button>
                    <button
                      type="button"
                      className={`asa-btn bad${reel && permissions.confirmerAnnuler ? "" : " off"}`}
                      disabled={!reel}
                      onClick={() => ouvrirAnnulation(creneau.heure)}
                    >
                      Annuler
                    </button>
                  </div>
                </div>
                {enReprogrammation === creneau.heure && (
                  <div className="asa-reprog">
                    <div className="lbl">Choisir un nouvel horaire (même journée) :</div>
                    <div className="asa-slots">
                      {creneauxLibres.map((libre) => (
                        <button
                          key={libre.heure}
                          type="button"
                          className="asa-slot"
                          onClick={() => reprogrammer(creneau.heure, libre.heure)}
                        >
                          {libre.heure}
                        </button>
                      ))}
                      {creneauxLibres.length === 0 && (
                        <p className="muted" style={{ fontSize: 11.5 }}>
                          Aucun créneau libre ce jour.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {chargement && (
            <>
              <Squelette className="mt-2 h-[56px] rounded-xl" />
              <Squelette className="mt-2 h-[56px] rounded-xl" />
              <Squelette className="mt-2 h-[56px] rounded-xl" />
            </>
          )}
          {!chargement && rdvJour.length === 0 && (
            <p className="muted" style={{ fontSize: 13 }}>
              Aucun rendez-vous ce jour.
            </p>
          )}
        </div>
      </div>

      {/* ===== Version web (inchangée) ===== */}
      <div className="hidden md:block">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">Rendez-vous</h2>
          <small className="text-[13px] text-muted">
            Confirmer, annuler ou reprogrammer — sans accès au dossier médical
          </small>
        </div>
        <div className="flex flex-wrap gap-2">
          {peutCreer ? (
            <Link
              href="/espace-assistant/nouveau-rdv"
              className="pointer-coarse:py-[13px] rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover"
            >
              + Nouveau RDV
            </Link>
          ) : (
            <span
              title="Permission « Créer un rendez-vous pour un patient » non accordée"
              className="cursor-not-allowed rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white opacity-50"
            >
              + Nouveau RDV 🔒
            </span>
          )}
          <button
            type="button"
            onClick={() => decaler(-1)}
            className="rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            ‹ Hier
          </button>
          <button
            type="button"
            onClick={() => setDateISO(versISO(new Date()))}
            className="rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            Aujourd’hui
          </button>
          <button
            type="button"
            onClick={() => decaler(1)}
            className="rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg"
          >
            Demain ›
          </button>
        </div>
      </div>

      <div className="mb-[18px] flex items-start gap-[9px] rounded-xl border border-teal-line bg-teal-soft px-[14px] py-3 text-[12.5px] font-semibold leading-relaxed text-blue">
        <span aria-hidden>🔒</span>
        <div>
          Vous voyez le <b>nom</b>, le <b>motif</b> et le <b>contact</b> du patient pour organiser
          le rendez-vous. L’historique médical reste réservé au médecin.
        </div>
      </div>

      {erreur && (
        <div className="mb-4 rounded-xl border border-red-line bg-red-soft px-[14px] py-3 text-[12.5px] font-bold text-red">
          {erreur}
        </div>
      )}

      <div className="rounded-2xl border border-line bg-white p-5">
        <h3 className="mb-[14px] text-[15px] font-extrabold">
          {capitaliser(formatDateLongue(dateISO))}
        </h3>
        {rdvJour.map((creneau) => {
          const reel = true;
          return (
            <div key={creneau.heure} className="mb-[10px] last:mb-0">
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-[13px]">
                <span className="flex-none rounded-[9px] bg-teal-soft px-[11px] py-[9px] text-[13px] font-extrabold text-blue">
                  {creneau.heure}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block text-[13.5px]">{creneau.patient}</b>
                  <small className="text-xs text-muted">
                    {creneau.motif}

                  </small>
                </span>
                <span
                  className={`flex-none rounded-full px-2.5 py-1 text-[11.5px] font-bold ${classeStatut(
                    statutAffiche({ date: dateISO, heure: creneau.heure, statut: creneau.statutRdv ?? "" })
                  )}`}
                >
                  {libelleStatut(
                    statutAffiche({ date: dateISO, heure: creneau.heure, statut: creneau.statutRdv ?? "" })
                  )}
                </span>
                <span className="flex flex-wrap justify-end gap-2">
                  {estConfirmable({
                    date: dateISO,
                    heure: creneau.heure,
                    statut: creneau.statutRdv ?? "",
                  }) && (
                    <button
                      type="button"
                      disabled={!reel || occupe}
                      title={
                        reel
                          ? undefined
                          : "Rendez-vous de démonstration — réservez un vrai RDV pour tester"
                      }
                      onClick={() => confirmer(creneau.heure)}
                      className={`rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg ${
                        reel && permissions.confirmerAnnuler ? "" : "cursor-not-allowed opacity-50"
                      }`}
                    >
                      ✓ Confirmer
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!reel}
                    title={
                      reel
                        ? undefined
                        : "Rendez-vous de démonstration — réservez un vrai RDV pour tester"
                    }
                    onClick={() => ouvrirReprogrammation(creneau.heure)}
                    className={`rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg ${
                      reel && permissions.reprogrammer ? "" : "cursor-not-allowed opacity-50"
                    }`}
                  >
                    Reprogrammer
                  </button>
                  <button
                    type="button"
                    disabled={!reel}
                    title={
                      reel
                        ? undefined
                        : "Rendez-vous de démonstration — réservez un vrai RDV pour tester"
                    }
                    onClick={() => ouvrirAnnulation(creneau.heure)}
                    className={`rounded-[9px] border-[1.5px] border-red-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-red transition-colors hover:bg-red-soft ${
                      reel && permissions.confirmerAnnuler ? "" : "cursor-not-allowed opacity-50"
                    }`}
                  >
                    Annuler
                  </button>
                  <ActionsPresence
                    dateISO={dateISO}
                    creneau={creneau}
                    variante="web"
                    occupe={occupe}
                    corrige={corrige === creneau.heure}
                    onToggleCorrige={() =>
                      setCorrige(corrige === creneau.heure ? null : creneau.heure)
                    }
                    onPresent={(c) => presence(creneau.heure, (id) => qualifierRdv(id, "present", c))}
                    onHonore={(c) => presence(creneau.heure, (id) => qualifierRdv(id, "honore", c))}
                    onAbsent={(c) => presence(creneau.heure, (id) => marquerAbsentRdv(id, { correction: c }))}
                  />
                </span>
              </div>
              {enReprogrammation === creneau.heure && (
                <div className="mt-2 rounded-xl border border-dashed border-line bg-card p-3">
                  <div className="mb-2 text-[12.5px] font-bold">
                    Choisir un nouvel horaire (même journée) :
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {creneauxLibres.map((libre) => (
                      <button
                        key={libre.heure}
                        type="button"
                        onClick={() => reprogrammer(creneau.heure, libre.heure)}
                        className="rounded-[10px] border-[1.5px] border-line bg-white px-3 py-2 text-[12.5px] font-bold text-blue hover:border-teal"
                      >
                        {libre.heure}
                      </button>
                    ))}
                    {creneauxLibres.length === 0 && (
                      <p className="text-xs text-muted">Aucun créneau libre ce jour.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {chargement && (
          <div className="grid gap-2">
            <Squelette className="h-[64px] rounded-xl" />
            <Squelette className="h-[64px] rounded-xl" />
            <Squelette className="h-[64px] rounded-xl" />
          </div>
        )}
        {!chargement && rdvJour.length === 0 && (
          <p className="text-[13px] text-muted">Aucun rendez-vous ce jour.</p>
        )}
      </div>
      </div>

      {/* Le motif d’annulation : même écran que pour le praticien. */}
      {annulation && rdvJour.find((c) => c.heure === annulation)?.rdvId && (
        <DialogueAnnulationRdv
          rdvId={rdvJour.find((c) => c.heure === annulation)!.rdvId!}
          sousTitre={`${capitaliser(formatDateLongue(dateISO))} · ${annulation}`}
          parLePraticien={false}
          onFermer={() => setAnnulation(null)}
          apres={recharger}
        />
      )}
    </AssistantShell>
  );
}

/**
 * Les actions de présence d'un rendez-vous, partagées par les deux versions.
 * On ne propose que ce qui a un sens — « honoré » / « non honoré » sur un
 * rendez-vous passé, « présent » tant que rien n'est tranché. La correction
 * est le seul chemin des retours arrière (voir migration 0075).
 */
function ActionsPresence({
  dateISO,
  creneau,
  variante,
  occupe,
  corrige,
  onToggleCorrige,
  onPresent,
  onHonore,
  onAbsent,
}: {
  dateISO: string;
  creneau: CreneauAgenda;
  variante: "mobile" | "web";
  occupe: boolean;
  corrige: boolean;
  onToggleCorrige: () => void;
  onPresent: (correction?: boolean) => void;
  onHonore: (correction?: boolean) => void;
  onAbsent: (correction?: boolean) => void;
}) {
  const rdv = { date: dateISO, heure: creneau.heure, statut: creneau.statutRdv ?? "" };
  const etat = statutAffiche(rdv);
  const passe = rdvPasse(rdv.date, rdv.heure);
  /*
   * Sur mobile, chaque action reçoit une couleur sémantique (`.asa-btn`) :
   * Présent en primaire, Honoré en vert, Non honoré en rouge, Corriger neutre.
   * Sur le web, on garde la pastille neutre unique de la maquette d'origine.
   */
  const clsWeb =
    "rounded-[9px] border-[1.5px] border-line bg-white px-3 py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg disabled:opacity-50";
  const cl = (variant: "prim" | "ok" | "bad" | "ghost") =>
    variante === "mobile" ? `asa-btn ${variant}` : clsWeb;

  if (corrige && estCorrigeable(rdv)) {
    return (
      <>
        {rdv.statut !== "present" && (
          <button type="button" className={cl("prim")} disabled={occupe} onClick={() => onPresent(true)}>
            → Présent
          </button>
        )}
        {rdv.statut !== "honore" && passe && (
          <button type="button" className={cl("ok")} disabled={occupe} onClick={() => onHonore(true)}>
            → Honoré
          </button>
        )}
        {rdv.statut !== "absent" && passe && (
          <button type="button" className={cl("bad")} disabled={occupe} onClick={() => onAbsent(true)}>
            → Non honoré
          </button>
        )}
        <button type="button" className={cl("ghost")} disabled={occupe} onClick={onToggleCorrige}>
          Annuler
        </button>
      </>
    );
  }

  return (
    <>
      {estMarquablePresent(rdv) && (
        <button type="button" className={cl("prim")} disabled={occupe} onClick={() => onPresent()}>
          Présent
        </button>
      )}
      {(etat === "present" || etat === "a_qualifier") && (
        <button type="button" className={cl("ok")} disabled={occupe} onClick={() => onHonore()}>
          Honoré
        </button>
      )}
      {etat === "a_qualifier" && (
        <button type="button" className={cl("bad")} disabled={occupe} onClick={() => onAbsent()}>
          Non honoré
        </button>
      )}
      {estCorrigeable(rdv) && (
        <button
          type="button"
          className={cl("ghost")}
          disabled={occupe}
          aria-expanded={corrige}
          onClick={onToggleCorrige}
        >
          Corriger
        </button>
      )}
    </>
  );
}
