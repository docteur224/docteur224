"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { PatientSuivi, ReglagesSuivi, StatutAbsence, formatPourcent, libelleSuivi } from "@/components/assistant/FenetresSuivi";
import ReglagesAbsence from "@/components/medecin/ReglagesAbsence";
import {
  Bouton, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Ligne, LignesAttente, Message, Tableau,
} from "@/components/vitalis/base";
import { Liste, Segments } from "@/components/vitalis/champs";
import { CalendarX, CircleCheck, Eye, Settings, UserCheck, UserX, Wallet } from "@/components/vitalis/icones";
import { formatDateCourte } from "@/lib/dates";
import { useContextePro } from "@/lib/pro";
import {
  formatMontantGnf, manqueAGagner, tauxNoShow, tauxNoShowMois, type NiveauAbsence,
} from "@/lib/suivi-absence";
import { moisAbrege, useSuiviAbsence, type LigneSuivi } from "@/lib/suivi-absence-donnees";

/*
 * Rendez-vous non honorés, pour les espaces médecin et assistant. L'écran
 * informe, il ne bloque personne. Seul le médecin règle les seuils et lit son
 * manque à gagner ; rien ne mène au dossier du patient depuis l'espace assistant.
 */
type Tri = "absences" | "taux" | "derniere" | "nom";
type Filtre = "tous" | NiveauAbsence;

const TYPES = { compte: "Compte patient", proche: "Proche d’un patient", sans_compte: "Fiche cabinet" };
const nomDe = (l: LigneSuivi) => `${l.prenom} ${l.nom}`.trim() || "Patient";

/** À égalité, l'ordre retombe sur le nom : il ne saute pas d'une lecture à l'autre. */
function trier(lignes: LigneSuivi[], tri: Tri): LigneSuivi[] {
  const parNom = (a: LigneSuivi, b: LigneSuivi) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, "fr");
  const ordre = {
    nom: () => 0,
    absences: (a: LigneSuivi, b: LigneSuivi) => b.absences - a.absences,
    taux: (a: LigneSuivi, b: LigneSuivi) => tauxNoShow(b) - tauxNoShow(a),
    derniere: (a: LigneSuivi, b: LigneSuivi) => (b.derniereAbsence ?? "").localeCompare(a.derniereAbsence ?? ""),
  }[tri];
  return [...lignes].sort((a, b) => ordre(a, b) || parNom(a, b));
}

export default function SuiviAbsence({ lienFiche }: {
  /** Adresse du dossier d'un patient, dans l'espace médecin seulement. */
  lienFiche?: (cle: string) => string;
}) {
  const { medecin, medecinId, role, chargement: contexte } = useContextePro();
  const titulaire = role === "medecin";
  const [periode, setPeriode] = useState<number | null>(null);
  const [niveau, setNiveau] = useState<Filtre>("tous");
  const [tri, setTri] = useState<Tri>("absences");
  const [reglages, setReglages] = useState(false);
  const suivi = useSuiviAbsence(medecinId ?? undefined, periode);
  const { lignes, resume, mois, parametres, recharger } = suivi;
  const chargement = suivi.chargement || (contexte && !medecinId);
  const erreur = suivi.erreur || (!contexte && !medecinId);

  // Arrivée depuis un signal (`?patient=c-…`) : la fiche s'ouvre d'elle-même,
  // tant que rien n'a été ouvert ou refermé ici.
  const demande = useSearchParams().get("patient");
  const [choix, setChoix] = useState<{ ligne: LigneSuivi | null } | null>(null);
  const ouvert = choix ? choix.ligne : (lignes.find((l) => l.cle === demande) ?? null);
  const ouvrir = (ligne: LigneSuivi | null) => setChoix({ ligne });

  const nombre = (n: NiveauAbsence) => lignes.filter((l) => l.niveau === n).length;
  const affichees = trier(niveau === "tous" ? lignes : lignes.filter((l) => l.niveau === niveau), tri);

  const courant = mois.at(-1);
  const precedent = mois.at(-2);
  const taux = tauxNoShowMois(courant);
  const avant = tauxNoShowMois(precedent);
  const ecart = taux !== null && avant !== null ? taux - avant : null;
  const perte = manqueAGagner(resume?.absences ?? 0, resume?.tarifReference ?? null);
  const nomMois = precedent && moisAbrege(precedent.mois).toLowerCase();

  return (
    <>
      <EnTetePage titre="Suivi d’absence" description="Les rendez-vous non honorés, pour en parler au bon moment">
        <Bouton icone={Settings} disabled={chargement || erreur} onClick={() => setReglages(true)}>{titulaire ? "Réglages" : "Voir les réglages"}</Bouton>
      </EnTetePage>

      {erreur ? (
        <Carte corps={false}><EtatErreur titre="Le suivi n’a pas pu être chargé" reessayer={recharger} /></Carte>
      ) : (
        <>
          <Indicateurs>
            <Indicateur
              libelle="Absences ce mois" icone={UserX} chargement={chargement} valeur={taux === null ? null : formatPourcent(taux)}
              precision={
                ecart !== null ? `${ecart > 0 ? "+" : ecart < 0 ? "−" : "="} ${formatPourcent(Math.abs(ecart))} par rapport à ${nomMois}`
                  : precedent ? `Aucun rendez-vous terminé en ${nomMois}` : undefined
              }
            />
            <Indicateur
              libelle="Créneaux perdus" icone={CalendarX} chargement={chargement} valeur={resume?.absences ?? 0}
              precision={resume ? `Sur ${resume.periodeMois} mois` : undefined}
            />
            <Indicateur
              libelle="À surveiller" icone={Eye} chargement={chargement} valeur={nombre("a_surveiller")}
              precision={chargement ? undefined : `${nombre("a_risque")} aux absences répétées`}
            />
            {/* Les revenus ne concernent que le médecin ; sans prix ferme, pas de montant à donner. */}
            {titulaire && perte !== null ? (
              <Indicateur
                libelle="Manque à gagner estimé" icone={Wallet} chargement={chargement} valeur={formatMontantGnf(perte)}
                precision="Créneaux perdus × tarif de référence"
              />
            ) : (
              <Indicateur
                libelle="Taux de présence" icone={UserCheck} chargement={chargement} valeur={taux === null ? null : formatPourcent(1 - taux)}
                precision="Ce mois"
              />
            )}
          </Indicateurs>

          <Carte corps={false}>
            <div className="vt-filtres">
              <Segments
                libelle="Niveau de signal" valeur={niveau} onChange={setNiveau}
                options={[
                  { cle: "tous", libelle: "Tous" },
                  { cle: "a_surveiller", libelle: "À surveiller", nombre: chargement ? undefined : nombre("a_surveiller") },
                  { cle: "a_risque", libelle: "Absences répétées", nombre: chargement ? undefined : nombre("a_risque") },
                ]}
              />
              <div className="vt-rangee vt-filtres-listes">
                <Liste compacte libelle="Trier par" value={tri} onChange={(e) => setTri(e.target.value as Tri)}>
                  <option value="absences">Trier par absences</option>
                  <option value="taux">Trier par taux d’absence</option>
                  <option value="derniere">Trier par dernière absence</option>
                  <option value="nom">Trier par nom</option>
                </Liste>
                <Liste
                  compacte libelle="Période observée" value={periode ?? ""}
                  onChange={(e) => setPeriode(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">{titulaire ? "Ma période" : "Période du médecin"}</option>
                  {[3, 6, 12, 24].map((m) => <option key={m} value={m}>{m} mois</option>)}
                </Liste>
              </div>
            </div>
            {!chargement && affichees.length === 0 ? (
              <EtatVide icone={CircleCheck} titre={niveau === "tous" ? "Aucune absence sur la période" : "Aucun patient à ce niveau"}>
                {niveau === "tous"
                  ? "Les rendez-vous marqués « non honoré » apparaissent ici."
                  : "Élargissez le niveau de signal ou la période pour voir d’autres patients."}
              </EtatVide>
            ) : (
              <Tableau
                large legende="Patients ayant au moins une absence sur la période, avec leur niveau de signal"
                colonnes={[
                  { titre: "Patient" }, { titre: "Absences", droite: true }, { titre: "Taux", droite: true }, { titre: "Dernière" },
                  { titre: "Signal" }, { titre: "Suivi" }, { titre: "Actions", droite: true },
                ]}
              >
                {chargement ? <LignesAttente lignes={4} colonnes={7} /> : affichees.map((l) => (
                  <Ligne key={l.cle}>
                    <Cellule genre="principale">
                      <span className="vt-fort">{nomDe(l)}</span>
                      <span className="vt-meta vt-bloc">{TYPES[l.type]}</span>
                    </Cellule>
                    <Cellule genre="droite" titre="Absences">{l.absences} sur {l.termines}</Cellule>
                    <Cellule genre="droite" titre="Taux">{formatPourcent(tauxNoShow(l))}</Cellule>
                    <Cellule titre="Dernière">{l.derniereAbsence ? formatDateCourte(l.derniereAbsence) : "—"}</Cellule>
                    <Cellule titre="Signal"><StatutAbsence niveau={l.niveau} /></Cellule>
                    <Cellule titre="Suivi">{libelleSuivi(l)}</Cellule>
                    <Cellule genre="actions"><Bouton aria-label={`Ouvrir le suivi de ${nomDe(l)}`} onClick={() => ouvrir(l)}>Ouvrir</Bouton></Cellule>
                  </Ligne>
                ))}
              </Tableau>
            )}
          </Carte>
          <Message ton="neutre">
            Les rendez-vous annulés à l’avance ne comptent pas comme des absences. Un patient signalé garde exactement les mêmes droits de
            réservation : cet écran informe, il ne restreint rien.
          </Message>
        </>
      )}

      {ouvert && (
        <PatientSuivi
          key={ouvert.cle} ligne={ouvert} nom={nomDe(ouvert)} parametres={parametres}
          professionnel={medecin ? `${medecin.civilite} ${medecin.prenom} ${medecin.nom}`.replace(/\s+/g, " ").trim() : "votre praticien"}
          lienFiche={lienFiche?.(ouvert.cle)} onFermer={() => ouvrir(null)} apres={recharger}
        />
      )}
      {reglages && (titulaire && medecinId ? (
        <ReglagesAbsence medecinId={medecinId} parametres={parametres} onFermer={() => setReglages(false)} apres={recharger} />
      ) : (
        <ReglagesSuivi parametres={parametres} onFermer={() => setReglages(false)} />
      ))}
    </>
  );
}
