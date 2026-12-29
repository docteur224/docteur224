"use client";

import Link from "next/link";
import { useState } from "react";
import { StatutRdv } from "@/components/assistant/communs";
import { Attente, Bouton, Carte, EtatErreur, EtatVide } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Calendar, ChevronRight, House } from "@/components/vitalis/icones";
import {
  HORIZON_RESERVATION_JOURS, JOURS_COURTS, MOIS_COURTS, calculerAge, capitaliser, depuisISO, formatDateLongue, versISO,
} from "@/lib/dates";
import type { RdvAgenda } from "@/lib/pro";
import { rdvPasse } from "@/lib/statuts-rdv";

/** « Jeu 31 déc. » */
const jourCourt = (iso: string) => {
  const d = depuisISO(iso);
  return `${JOURS_COURTS[d.getDay()]} ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}.`;
};

/** Les rendez-vous d'aujourd'hui, du prochain jour occupé, ou d'une date au choix. */
export default function ProchainsRdv({
  rdvs, chargement, erreur, recharger, horizon = HORIZON_RESERVATION_JOURS, lienFiche,
  agenda = { href: "/espace-assistant/rendez-vous", libelle: "Gérer les rendez-vous" },
}: {
  rdvs: RdvAgenda[];
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
  /** Jours lus en avance : au-delà, une date vide ne voudrait rien dire. */
  horizon?: number;
  /** Médecin seulement : chaque ligne ouvre alors le dossier du patient. */
  lienFiche?: (rdv: RdvAgenda) => string;
  agenda?: { href: string; libelle: string; detail?: string };
}) {
  const aujourdhui = versISO(new Date());
  const [jour, setJour] = useState(aujourdhui);
  const [voirPasses, setVoirPasses] = useState(false);

  const actifs = rdvs.filter((r) => r.statut !== "annule");
  // La liste arrive triée par date et par heure.
  const suivant = actifs.find((r) => r.date > aujourdhui)?.date;
  const duJour = actifs.filter((r) => r.date === jour);
  const annules = rdvs.filter((r) => r.date === jour && r.statut === "annule").length;
  const passes = jour === aujourdhui ? duJour.filter((r) => rdvPasse(r.date, r.heure)) : [];
  const aVenir = duJour.filter((r) => !passes.includes(r));
  const limite = new Date();
  limite.setDate(limite.getDate() + horizon);

  const choisir = (iso: string) => {
    setJour(iso);
    setVoirPasses(false);
  };

  const contenu = (r: RdvAgenda) => (
    <>
      <b className="vt-num">{r.heure}</b>
      <div className="vt-ligne-texte">
        <p className="vt-fort">{r.beneficiaire}</p>
        <p className="vt-meta">
          {[
            r.motif || "Consultation",
            r.dateNaissance && `${calculerAge(r.dateNaissance)} ans`,
          ].filter(Boolean).join(" · ")}
        </p>
        {r.lieu === "domicile" && <p className="vt-meta vt-avec-icone"><House taille={14} />À domicile</p>}
      </div>
      <StatutRdv rdv={r} />
    </>
  );
  const ligne = (r: RdvAgenda) => lienFiche ? (
    <li key={r.id}>
      <Link href={lienFiche(r)} className="vt-ligne vt-ligne-lien">
        {contenu(r)}<ChevronRight taille={16} /><span className="vt-cache">Ouvrir la fiche patient</span>
      </Link>
    </li>
  ) : (
    <li key={r.id} className="vt-ligne">{contenu(r)}</li>
  );

  return (
    <Carte
      titre="Prochains rendez-vous" corps={false}
      description={chargement || erreur ? undefined : (
        `${capitaliser(formatDateLongue(jour))} · ${duJour.length} rendez-vous${annules ? `, ${annules} annulé${annules > 1 ? "s" : ""}` : ""}`
      )}
    >
      <div className="vt-carte-corps vt-rangee vt-entre">
        <Segments
          libelle="Jour affiché" valeur={jour} onChange={choisir}
          options={[
            { cle: aujourdhui, libelle: "Aujourd’hui" },
            ...(suivant ? [{ cle: suivant, libelle: jourCourt(suivant) }] : []),
          ]}
        />
        <label className="vt-agenda-aller">
          Aller au
          <input
            type="date" className="vt-saisie" value={jour} min={aujourdhui} max={versISO(limite)}
            onChange={(e) => e.target.value && choisir(e.target.value)}
          />
        </label>
      </div>
      {chargement ? (
        [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={36} /></div>)
      ) : erreur ? (
        <EtatErreur titre="Les rendez-vous n’ont pas pu être chargés" reessayer={recharger} />
      ) : (
        <>
          {passes.length > 0 && (
            <div className="vt-ligne">
              <p className="vt-ligne-texte vt-meta">
                {passes.length} rendez-vous déjà passé{passes.length > 1 ? "s" : ""}
                {lienFiche && ` : ${passes.map((r) => r.beneficiaire).join(", ")}`}
              </p>
              <Bouton niveau="tertiaire" petit aria-expanded={voirPasses} onClick={() => setVoirPasses((v) => !v)}>
                {voirPasses ? "Masquer" : "Afficher"}
              </Bouton>
            </div>
          )}
          <ul>
            {voirPasses && passes.map(ligne)}
            {aVenir.map(ligne)}
          </ul>
          {aVenir.length === 0 && (
            <EtatVide icone={Calendar} titre={`Aucun rendez-vous ${jour === aujourdhui ? "à venir aujourd’hui" : "ce jour-là"}`} />
          )}
        </>
      )}
      <Link href={agenda.href} className="vt-ligne vt-ligne-lien">
        <span className="vt-ligne-texte">
          <span className="vt-fort vt-bloc">{agenda.libelle}</span>
          {agenda.detail && <span className="vt-meta">{agenda.detail}</span>}
        </span>
        <ChevronRight taille={16} />
      </Link>
    </Carte>
  );
}
