"use client";

import { useState } from "react";
import AnnulerRdv from "@/components/assistant/AnnulerRdv";
import { StatutRdv, lisible } from "@/components/assistant/communs";
import { Bouton, BoutonLien, Message, Statut } from "@/components/vitalis/base";
import { Fenetre } from "@/components/vitalis/fenetres";
import {
  CalendarCheck, CalendarPlus, Check, FolderOpen, Hospital, House, Pencil, UserCheck, UserX, type Icone,
} from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { calculerAge, capitaliser, formatDateCourte, formatDateLongue, versISO } from "@/lib/dates";
import {
  confirmerRdvMedecin, marquerAbsentRdv, qualifierRdv, useContextePro, type RdvAgenda,
} from "@/lib/pro";
import {
  DUREE_CONSULTATION_MINUTES, construireICS, formatTelephone, lienCarte, numeroComposable, telechargerICS,
} from "@/lib/rdv-utils";
import { estCorrigeable, estMarquablePresent, statutAffiche } from "@/lib/statuts-rdv";

/*
 * Un rendez-vous de l'agenda : qui vient et comment le joindre, son dossier à
 * un clic, puis les gestes sur son état. Annuler demande un motif et n'efface
 * rien ; un statut déjà posé ne revient en arrière que par « Corriger ».
 */

const LIBELLE_SOURCE: Record<string, string> = {
  en_ligne: "Pris en ligne par le patient",
  cabinet: "Saisi au cabinet",
  telephone: "Pris par téléphone",
};

/** « 14:00 » + la durée d'une consultation → « 14:30 ». */
export function heureDeFin(heure: string): string {
  const [h, min] = heure.split(":").map(Number);
  const total = h * 60 + min + DUREE_CONSULTATION_MINUTES;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

type Geste = { cle: string; libelle: string; icone?: Icone; danger?: boolean; fait: string; action: () => Promise<{ erreur?: string }> };

export default function DetailRdv({ rdv, onFermer, apres }: {
  rdv: RdvAgenda;
  onFermer: () => void;
  /** Rechargement de l'agenda après un changement d'état. */
  apres: () => void;
}) {
  const { medecin, permissions, role } = useContextePro();
  const verrou = useVerrou();
  const [annulation, setAnnulation] = useState(false);
  const [corrige, setCorrige] = useState(false);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState("");

  const peutAgir = role !== "assistant" || permissions.confirmerAnnuler;
  const aujourdhui = versISO(new Date());
  const maintenant = new Date().toTimeString().slice(0, 5);
  const depasse = (heure: string) => rdv.date < aujourdhui || (rdv.date === aujourdhui && heure <= maintenant);
  const etat = statutAffiche(rdv);
  // « Passé » au sens de la base (date et heure de début) : ce que teste
  // `qualifier_rdv` avant d'accepter « honoré » ou « non honoré ».
  const horaireDepasse = depasse(rdv.heure.slice(0, 5));
  const domicile = rdv.lieu === "domicile";
  const adresseCabinet = [medecin?.quartier, medecin?.ville].filter(Boolean).join(", ");
  const carte = domicile ? lienCarte({ adresse: rdv.adresseDomicile, ville: medecin?.ville }) : null;

  /* Le `rdv` affiché est figé : après un geste réussi, la fenêtre se ferme. */
  async function agir(g: Geste) {
    setEnCours(g.cle);
    setErreur("");
    const res = await g.action().catch((e: Error) => ({ erreur: e.message || "L’opération n’a pas abouti." }));
    setEnCours(null);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier(g.fait);
    apres();
    onFermer();
  }

  const bouton = (g: Geste) => (
    <Bouton
      key={g.cle} icone={g.icone} className={g.danger ? "vt-texte-danger" : undefined}
      enCours={enCours === g.cle} disabled={enCours !== null && enCours !== g.cle} onClick={() => verrou(() => agir(g))}
    >
      {g.libelle}
    </Bouton>
  );

  const gestes: (Geste | false)[] = [
    etat === "en_attente" && !horaireDepasse && {
      cle: "confirmer", libelle: "Confirmer", icone: Check, fait: "Rendez-vous confirmé.", action: () => confirmerRdvMedecin(rdv.id),
    },
    estMarquablePresent(rdv) && {
      cle: "present", libelle: "Patient présent", icone: UserCheck, fait: "Patient marqué présent.", action: () => qualifierRdv(rdv.id, "present"),
    },
    (etat === "present" || etat === "a_qualifier") && {
      cle: "honore", libelle: "Marquer honoré", icone: CalendarCheck, fait: "Rendez-vous marqué honoré.", action: () => qualifierRdv(rdv.id, "honore"),
    },
    etat === "a_qualifier" && {
      cle: "absent", libelle: "Non honoré", icone: UserX, danger: true, fait: "Rendez-vous marqué non honoré.", action: () => marquerAbsentRdv(rdv.id),
    },
  ];
  const corrections: (Geste | false)[] = [
    rdv.statut !== "present" && {
      cle: "c-present", libelle: "Présent", fait: "Statut corrigé : présent.", action: () => qualifierRdv(rdv.id, "present", true),
    },
    rdv.statut !== "honore" && horaireDepasse && {
      cle: "c-honore", libelle: "Honoré", fait: "Statut corrigé : honoré.", action: () => qualifierRdv(rdv.id, "honore", true),
    },
    rdv.statut !== "absent" && horaireDepasse && {
      cle: "c-absent", libelle: "Non honoré", fait: "Statut corrigé : non honoré.", action: () => marquerAbsentRdv(rdv.id, { correction: true }),
    },
  ];
  const vrais = (liste: (Geste | false)[]) => liste.filter((g): g is Geste => !!g);

  function ajouterAuCalendrier() {
    telechargerICS(
      `rdv-${rdv.date}-${rdv.heure.replace(":", "h")}.ics`,
      construireICS({
        id: rdv.id,
        date: rdv.date,
        heure: rdv.heure,
        titre: `${rdv.beneficiaire} — ${rdv.motif || "Consultation"}`,
        lieu: domicile ? rdv.adresseDomicile || "Visite à domicile" : adresseCabinet,
        description: `${rdv.motif || "Consultation"}${rdv.telephone ? ` · ${rdv.telephone}` : ""}`,
      })
    );
  }

  if (annulation) {
    return (
      <AnnulerRdv
        rdv={rdv} parLePraticien={role !== "assistant"} onFermer={() => setAnnulation(false)}
        apres={() => { apres(); onFermer(); }}
      />
    );
  }

  return (
    <Fenetre
      titre={rdv.beneficiaire}
      sousTitre={`${capitaliser(formatDateLongue(rdv.date))} · ${rdv.heure} – ${heureDeFin(rdv.heure)}`}
      onFermer={onFermer} bloquee={enCours !== null}
      pied={
        <>
          <Bouton icone={CalendarPlus} aria-label="Ajouter à mon calendrier (.ics)" onClick={ajouterAuCalendrier}>.ics</Bouton>
          <BoutonLien niveau="principal" icone={FolderOpen} href={`/espace-medecin/patients/${rdv.cle}`}>Ouvrir la fiche patient</BoutonLien>
        </>
      }
    >
      <div className="vt-pile">
        <div className="vt-rangee">
          <StatutRdv rdv={rdv} />
          <Statut ton={domicile ? "info" : "neutre"} icone={domicile ? House : Hospital}>
            {domicile ? "Visite à domicile" : "Au cabinet"}
          </Statut>
          {/* « À qualifier » dit déjà que l'heure est passée. */}
          {depasse(heureDeFin(rdv.heure)) && etat !== "a_qualifier" && <span className="vt-meta">Créneau passé</span>}
        </div>

        <dl className="vt-fiche">
          <div>
            <dt>Joindre le patient</dt>
            <dd>
              {rdv.telephone
                ? <a className="vt-lien vt-num" href={`tel:${numeroComposable(rdv.telephone)}`}>{formatTelephone(rdv.telephone)}</a>
                : "Aucun numéro enregistré"}
              {rdv.email && <><br /><a className="vt-lien" href={`mailto:${rdv.email}`}>{rdv.email}</a></>}
              {rdv.typeFiche === "proche" && rdv.titulaire && (
                <p className="vt-meta">
                  {capitaliser(rdv.lien || "proche")} de <b>{rdv.titulaire}</b> : c’est le titulaire du compte que vous joignez.
                </p>
              )}
            </dd>
          </div>
          <div><dt>Motif</dt><dd>{rdv.motif || "Consultation"}</dd></div>
          <div>
            <dt>Lieu</dt>
            <dd>
              {domicile ? `À domicile : ${rdv.adresseDomicile || "adresse non précisée"}` : adresseCabinet || "Au cabinet"}
              {carte && <>{" · "}<a className="vt-lien" href={carte} target="_blank" rel="noopener noreferrer">Ouvrir la carte</a></>}
            </dd>
          </div>
          <div>
            <dt>Fiche</dt>
            <dd>
              {rdv.typeFiche === "compte" ? "Compte patient"
                : rdv.typeFiche === "proche" ? "Proche d’un titulaire de compte" : "Fiche créée au cabinet (sans compte)"}
              {rdv.dateNaissance && ` · né(e) le ${formatDateCourte(rdv.dateNaissance)} (${calculerAge(rdv.dateNaissance)} ans)`}
            </dd>
          </div>
          <div>
            <dt>Origine</dt>
            <dd>{LIBELLE_SOURCE[rdv.source] ?? "Pris en ligne"} · le {formatDateCourte(rdv.creeLe.slice(0, 10))}</dd>
          </div>
          {rdv.motifAnnulation && <div><dt>Motif d’annulation</dt><dd>{rdv.motifAnnulation}</dd></div>}
        </dl>

        {rdv.statut !== "annule" && (peutAgir ? (
          <div className="vt-pile-serree">
            <div className="vt-rangee" role="group" aria-label="État du rendez-vous">
              {vrais(gestes).map(bouton)}
              {(rdv.statut === "en_attente" || rdv.statut === "confirme") && (
                <Bouton className="vt-texte-danger" disabled={enCours !== null} onClick={() => setAnnulation(true)}>Annuler</Bouton>
              )}
              {estCorrigeable(rdv) && (
                <Bouton icone={Pencil} disabled={enCours !== null} aria-expanded={corrige} onClick={() => setCorrige((v) => !v)}>
                  Corriger le statut
                </Bouton>
              )}
            </div>
            {corrige && estCorrigeable(rdv) && (
              <div className="vt-rangee" role="group" aria-label="Corriger en">
                <span className="vt-meta">Corriger en :</span>
                {vrais(corrections).map(bouton)}
              </div>
            )}
          </div>
        ) : (
          <Message ton="neutre">
            La permission « Confirmer / annuler les rendez-vous » ne vous a pas été accordée par le médecin : cet écran reste
            consultable, mais l’état du rendez-vous ne s’y modifie pas.
          </Message>
        ))}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
