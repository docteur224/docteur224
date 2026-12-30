"use client";

import { useSyncExternalStore } from "react";
import { Attente, Avatar, Bouton, BoutonIcone } from "@/components/vitalis/base";
import { Calendar, PanelLeftClose, PanelLeftOpen, TriangleAlert } from "@/components/vitalis/icones";
import { calculerAge, capitaliser, formatDateCourte } from "@/lib/dates";
import { usePatientsDuJour } from "@/lib/pro";

/*
 * Panneau « Patients du jour » de la fiche patient, à partir de 1024 px : la
 * file de la journée reste sous la main, et passer d'un patient au suivant ne
 * quitte pas la page. Replié, il ne garde que les initiales.
 *
 * Le choix est une préférence de l'appareil : il survit au changement de
 * patient comme au rechargement. Sans choix, le panneau est déployé sur les
 * écrans d'au moins 1600 px, replié en dessous.
 */

const CLE_STOCKAGE = "docteur224.panneau-jour";
const EVENEMENT = "docteur224:panneau-jour";
const ECRAN_LARGE = "(min-width: 1600px)";
type Etat = "deploye" | "retracte";

function lireEtat(): Etat {
  let choix: string | null = null;
  try {
    choix = localStorage.getItem(CLE_STOCKAGE);
  } catch {
    /* stockage indisponible : le réglage de départ */
  }
  if (choix === "deploye" || choix === "retracte") return choix;
  return window.matchMedia(ECRAN_LARGE).matches ? "deploye" : "retracte";
}

function sAbonner(rappel: () => void): () => void {
  const large = window.matchMedia(ECRAN_LARGE);
  window.addEventListener("storage", rappel);
  window.addEventListener(EVENEMENT, rappel);
  large.addEventListener("change", rappel);
  return () => {
    window.removeEventListener("storage", rappel);
    window.removeEventListener(EVENEMENT, rappel);
    large.removeEventListener("change", rappel);
  };
}

function basculer() {
  try {
    localStorage.setItem(CLE_STOCKAGE, lireEtat() === "deploye" ? "retracte" : "deploye");
  } catch {
    /* stockage indisponible : rien à retenir */
  }
  window.dispatchEvent(new Event(EVENEMENT));
}

const DATE_DU_JOUR = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

export default function PanneauPatientsDuJour({ medecinId, cleActive, onChoisir, rdvActif }: {
  medecinId: string | undefined;
  /** Dossier affiché : sa ligne est mise en évidence. */
  cleActive: string;
  onChoisir: (cle: string) => void;
  /** Rendez-vous ouvert (depuis une carte) : pour un patient à plusieurs RDV,
      sa ligne montre CE rendez-vous plutôt que le premier de la journée. */
  rdvActif?: string;
}) {
  const { patients, chargement, erreur, recharger } = usePatientsDuJour(medecinId, rdvActif);
  const deploye = useSyncExternalStore(sAbonner, lireEtat, () => "retracte" as Etat) === "deploye";

  return (
    <aside aria-label="Patients du jour" className="vt-carte vt-jour" data-deploye={deploye || undefined}>
      <div className="vt-jour-tete">
        <BoutonIcone
          libelle={deploye ? "Rétracter la liste des patients du jour" : "Déployer la liste des patients du jour"}
          icone={deploye ? PanelLeftClose : PanelLeftOpen} aria-expanded={deploye} aria-controls="liste-patients-jour" onClick={basculer}
        />
        {deploye && (
          <>
            <div className="vt-ligne-texte">
              <p className="vt-fort">Patients du jour</p>
              <p className="vt-meta">{capitaliser(DATE_DU_JOUR.format(new Date()))}</p>
            </div>
            {patients.length > 0 && <span className="vt-compteur">{patients.length}</span>}
          </>
        )}
      </div>
      {erreur && (
        <div className="vt-jour-etat" role="alert">
          {deploye ? (
            <>
              <p className="vt-fort">{patients.length ? "Liste non actualisée" : "Liste non lue"}</p>
              <p className="vt-meta">
                {patients.length ? "Elle peut avoir changé depuis." : "Les rendez-vous du jour n’ont pas pu être lus."}
              </p>
              <Bouton petit onClick={recharger}>Réessayer</Bouton>
            </>
          ) : (
            <BoutonIcone
              libelle="Patients du jour non lus : réessayer" icone={TriangleAlert} className="vt-texte-danger" onClick={recharger}
            />
          )}
        </div>
      )}
      <ol id="liste-patients-jour">
        {chargement ? (
          Array.from({ length: 4 }, (_, i) => <li key={i}><div className="vt-jour-patient"><Attente hauteur={32} /></div></li>)
        ) : patients.length === 0 && !erreur ? (
          <li className="vt-jour-etat" data-infobulle={deploye ? undefined : "Aucun rendez-vous aujourd’hui"}>
            {deploye ? (
              <>
                <p className="vt-fort">Journée libre</p>
                <p className="vt-meta">Aucun rendez-vous aujourd’hui.</p>
              </>
            ) : (
              <>
                <Calendar />
                <span className="vt-cache">Aucun rendez-vous aujourd’hui</span>
              </>
            )}
          </li>
        ) : (
          patients.map((p) => {
            const nom = `${p.prenom} ${p.nom}`.trim();
            return (
              <li key={p.cle}>
                <button
                  type="button" className="vt-jour-patient" aria-current={p.cle === cleActive ? "page" : undefined}
                  aria-label={
                    p.nbRdv > 1
                      ? `${nom}, ${p.nbRdv} rendez-vous aujourd'hui, affiché à ${p.heure}`
                      : `${nom}, rendez-vous à ${p.heure}`
                  }
                  data-infobulle={deploye ? undefined : `${nom} · ${p.heure}${p.nbRdv > 1 ? ` · ${p.nbRdv} RDV` : ""}`}
                  onClick={() => onChoisir(p.cle)}
                >
                  <Avatar nom={nom} />
                  {deploye && (
                    <>
                      <span className="vt-ligne-texte vt-coupe">
                        <span className="vt-bloc"><b className="vt-fort vt-majuscules">{p.nom}</b> {p.prenom}</span>
                        <span className="vt-bloc vt-meta vt-num">
                          {p.dateNaissance
                            ? `${formatDateCourte(p.dateNaissance)} · ${calculerAge(p.dateNaissance)} ans` : "Naissance non renseignée"}
                        </span>
                      </span>
                      <span className="vt-jour-heure">
                        <b className="vt-fort vt-num">{p.heure}</b>
                        {p.nbRdv > 1 && <span className="vt-meta">{p.nbRdv} RDV</span>}
                      </span>
                    </>
                  )}
                </button>
              </li>
            );
          })
        )}
      </ol>
    </aside>
  );
}
