"use client";

import { useState } from "react";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Choix } from "@/components/vitalis/champs";
import { Fenetre } from "@/components/vitalis/fenetres";
import { Download, FileText } from "@/components/vitalis/icones";
import { useVerrou } from "@/components/vitalis/verrou";
import { capitaliser, depuisISO, formatDateLongue, versISO } from "@/lib/dates";

/*
 * Export de l'agenda en classeur Excel ou en PDF.
 *
 * Le fichier est demandé par `fetch` plutôt que par un lien, pour pouvoir
 * MONTRER l'erreur : avec un `<a download>`, un refus du serveur s'enregistre
 * en silence dans un fichier .xlsx illisible.
 */

type Portee = "jour" | "semaine" | "mois" | "personnalise";

const PORTEES: { cle: Portee; libelle: string }[] = [
  { cle: "jour", libelle: "Ce jour" },
  { cle: "semaine", libelle: "Cette semaine" },
  { cle: "mois", libelle: "Ce mois" },
  { cle: "personnalise", libelle: "Période libre" },
];

/** Lundi de la semaine contenant `iso`. */
function lundi(iso: string): Date {
  const d = depuisISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
function decaler(d: Date, jours: number): Date {
  const copie = new Date(d);
  copie.setDate(copie.getDate() + jours);
  return copie;
}

export default function ExporterAgenda({ dateISO, onFermer }: {
  /** Jour affiché à l'écran : il sert d'ancre aux périodes proposées. */
  dateISO: string;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const [portee, setPortee] = useState<Portee>("semaine");
  const [debutLibre, setDebutLibre] = useState(dateISO);
  const [finLibre, setFinLibre] = useState(versISO(decaler(depuisISO(dateISO), 6)));
  const [annules, setAnnules] = useState(false);
  const [enCours, setEnCours] = useState<"xlsx" | "pdf" | null>(null);
  const [erreur, setErreur] = useState("");

  const jour = depuisISO(dateISO);
  const periode = {
    jour: { debut: dateISO, fin: dateISO },
    semaine: { debut: versISO(lundi(dateISO)), fin: versISO(decaler(lundi(dateISO), 6)) },
    mois: {
      debut: versISO(new Date(jour.getFullYear(), jour.getMonth(), 1)),
      fin: versISO(new Date(jour.getFullYear(), jour.getMonth() + 1, 0)),
    },
    personnalise: { debut: debutLibre, fin: finLibre },
  }[portee];

  const probleme = !periode.debut || !periode.fin ? "Renseignez les deux dates de la période."
    : periode.debut > periode.fin ? "La date de fin précède la date de début." : null;

  async function telecharger(format: "xlsx" | "pdf") {
    setEnCours(format);
    setErreur("");
    try {
      const reponse = await fetch(
        `/api/medecin/agenda-export?debut=${periode.debut}&fin=${periode.fin}&format=${format}&annules=${annules ? "1" : "0"}`
      );
      if (!reponse.ok) {
        const corps = await reponse.json().catch(() => null);
        setErreur(corps?.erreur ?? "Export impossible pour le moment.");
        return;
      }
      const url = URL.createObjectURL(await reponse.blob());
      const lien = document.createElement("a");
      lien.href = url;
      lien.download = periode.debut === periode.fin
        ? `agenda-${periode.debut}.${format}`
        : `agenda-${periode.debut}-au-${periode.fin}.${format}`;
      document.body.appendChild(lien);
      lien.click();
      lien.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErreur("Téléchargement interrompu : vérifiez votre connexion, puis réessayez.");
    } finally {
      setEnCours(null);
    }
  }

  return (
    <Fenetre
      titre="Exporter l’agenda" sousTitre="Classeur Excel ou document PDF" onFermer={onFermer} bloquee={enCours !== null}
      pied={
        <>
          <Bouton
            icone={Download} disabled={!!probleme || enCours === "pdf"} enCours={enCours === "xlsx"}
            onClick={() => verrou(() => telecharger("xlsx"))}
          >
            {enCours === "xlsx" ? "Génération…" : "Excel (.xlsx)"}
          </Bouton>
          <Bouton
            niveau="principal" icone={FileText} disabled={!!probleme || enCours === "xlsx"} enCours={enCours === "pdf"}
            onClick={() => verrou(() => telecharger("pdf"))}
          >
            {enCours === "pdf" ? "Génération…" : "PDF"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <fieldset className="vt-pile-serree">
          <legend className="vt-legende">Période</legend>
          {PORTEES.map((p) => (
            <Choix key={p.cle} type="radio" name="periode-export" checked={portee === p.cle} onChange={() => setPortee(p.cle)}>
              {p.libelle}
            </Choix>
          ))}
        </fieldset>
        {portee === "personnalise" && (
          <div className="vt-duo">
            <Champ libelle="Du" type="date" value={debutLibre} onChange={(e) => setDebutLibre(e.target.value)} />
            <Champ libelle="Au" type="date" value={finLibre} onChange={(e) => setFinLibre(e.target.value)} />
          </div>
        )}
        <div aria-live="polite">
          {probleme ? <Message ton="danger">{probleme}</Message> : (
            <p className="vt-fort">
              {periode.debut === periode.fin
                ? capitaliser(formatDateLongue(periode.debut))
                : `Du ${formatDateLongue(periode.debut)} au ${formatDateLongue(periode.fin)}`}
            </p>
          )}
        </div>
        <Choix checked={annules} onChange={(e) => setAnnules(e.target.checked)}>
          Inclure les rendez-vous annulés
          <span className="vt-meta vt-bloc">
            Avec leur motif d’annulation. Utile pour un point d’activité, encombrant pour une feuille de route de la journée.
          </span>
        </Choix>
        <Message ton="attente">
          Le fichier contient des noms, des numéros et des motifs de consultation : ce sont des données de santé. Conservez-le
          sur un poste du cabinet et ne le transmettez pas par messagerie ordinaire.
        </Message>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
