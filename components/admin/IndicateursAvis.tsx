"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Attente, Bouton, Carte, Cellule, EtatErreur, EtatVide, Indicateur, Indicateurs, Ligne, LignesAttente, Message, Statut,
  Tableau,
} from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Clock, Star, Users } from "@/components/vitalis/icones";
import {
  useClassementMedecins, useRepartitionAvis, useSeuilFiabilite, useStatsAvis, type LigneClassement,
  type OrdreClassement,
} from "@/lib/admin";
import { formatNote } from "@/lib/format";

/*
 * Indicateurs d'avis : chiffres clés, répartition des notes, classements des
 * médecins. Tout vient des fonctions SQL de la migration 0012 : l'agrégation
 * reste en base, le navigateur ne rapatrie pas les avis pour en faire la
 * moyenne.
 */

const pourcent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
const pluriel = (n: number) => (n > 1 ? "s" : "");

const ORDRES: { cle: OrdreClassement; libelle: string; aide: string }[] = [
  {
    cle: "meilleurs", libelle: "Mieux notés",
    aide: "Classement pondéré : un médecin peu noté ne peut pas doubler un médecin très noté sur un coup de chance.",
  },
  {
    cle: "moins_bons", libelle: "À accompagner",
    aide: "Les moins bien notés. Un seul avis négatif ne suffit pas à conclure : regardez le nombre d’avis avant d’agir.",
  },
  {
    cle: "plus_avis", libelle: "Plus d’avis",
    aide: "Les médecins dont les patients parlent le plus. Un volume élevé rend la note d’autant plus fiable.",
  },
  {
    cle: "sans_avis", libelle: "Aucun avis",
    aide: "Ces médecins n’ont jamais été notés : invisibles au tri par note, ce sont eux qu’il faut relancer.",
  },
];

const LIMITES = [5, 10, 20].map((n) => ({ cle: String(n), libelle: `Top ${n}` }));

export default function IndicateursAvis() {
  const { stats, ...lectureStats } = useStatsAvis();
  const { repartition, ...lectureRepartition } = useRepartitionAvis();
  const seuil = useSeuilFiabilite();

  const evolution = stats.avisCeMois - stats.avisMoisPrecedent;
  const sansAvis = stats.medecinsValides - stats.medecinsNotes;
  const moyenne = stats.avisPublies > 0 ? formatNote(stats.noteMoyenne) : null;
  /** Une donnée illisible n'est pas un zéro. */
  const chiffre = (valeur: number | string | null, precision: string) => ({
    chargement: lectureStats.chargement,
    valeur: lectureStats.erreur ? null : valeur,
    precision: lectureStats.erreur ? "Donnée indisponible" : precision,
  });

  return (
    <div className="vt-pile">
      {lectureStats.erreur && (
        <Message ton="danger" action={<Bouton petit onClick={lectureStats.recharger}>Réessayer</Bouton>}>
          Les indicateurs n’ont pas pu être lus.
        </Message>
      )}
      <Indicateurs>
        <Indicateur libelle="Note moyenne" unite="sur 5" {...chiffre(moyenne, `${stats.avisPublies} avis publié${pluriel(stats.avisPublies)}`)} />
        <Indicateur
          libelle="Avis ce mois-ci"
          {...chiffre(
            stats.avisCeMois,
            stats.avisMoisPrecedent === 0 ? "Premier mois de mesure" : `${evolution >= 0 ? "+" : "−"}${Math.abs(evolution)} par rapport au mois dernier`
          )}
        />
        <Indicateur
          libelle="Satisfaction" unite="%"
          {...chiffre(pourcent(stats.nbPositifs, stats.avisPublies), `${stats.nbPositifs} avis à 4 étoiles et plus`)}
        />
        <Indicateur
          libelle="Taux de réponse" unite="%"
          {...chiffre(pourcent(stats.nbAvecReponse, stats.avisPublies), `${stats.nbAvecReponse} avis avec une réponse`)}
        />
        <Indicateur
          libelle="Médecins notés" unite={`sur ${stats.medecinsValides}`}
          {...chiffre(stats.medecinsNotes, `${sansAvis} sans aucun avis`)}
        />
        <Indicateur
          libelle="À traiter"
          {...chiffre(
            stats.signalementsOuverts + stats.nbSansReponse7j,
            `${stats.signalementsOuverts} signalement${pluriel(stats.signalementsOuverts)}, ${stats.nbSansReponse7j} sans réponse depuis plus de 7 jours`
          )}
        />
      </Indicateurs>

      <div className="vt-duo">
        <Carte titre="Répartition des notes" corps={!lectureRepartition.erreur}>
          {lectureRepartition.erreur ? (
            <EtatErreur titre="La répartition n’a pas pu être lue" reessayer={lectureRepartition.recharger} />
          ) : lectureRepartition.chargement ? (
            <Attente hauteur={148} />
          ) : (
            <Repartition repartition={repartition} />
          )}
        </Carte>
        {/* Le classement est pondéré : sans explication, un 5,0 en troisième
            position passerait pour une erreur. */}
        <Carte titre="Comment lire le classement">
          <div className="vt-pile vt-pile-serree">
            <p>
              Le rang ne suit pas la moyenne brute mais une <b className="vt-fort">moyenne pondérée</b> : tant qu’un médecin a
              peu d’avis, sa note est ramenée vers la moyenne de la plateforme ({moyenne ?? "—"}). Sans cela, un médecin noté
              5,0 par un seul patient passerait devant un médecin noté 4,8 par quarante.
            </p>
            <p>
              La mention « Éligible » n’apparaît qu’à partir de <b className="vt-fort">{seuil} avis</b> : en dessous,
              l’échantillon est trop mince pour récompenser ou sanctionner qui que ce soit.
            </p>
          </div>
        </Carte>
      </div>

      <Classement />
    </div>
  );
}

function Repartition({ repartition }: { repartition: { etoiles: number; nb: number }[] }) {
  const total = repartition.reduce((somme, r) => somme + r.nb, 0);
  if (total === 0) return <p className="vt-meta">Aucun avis publié pour l’instant.</p>;
  return (
    <dl className="vt-repartition">
      {repartition.map((r) => (
        <div key={r.etoiles}>
          <dt>{r.etoiles} étoile{pluriel(r.etoiles)}</dt>
          <dd>
            <span className="vt-progression" aria-hidden="true"><span style={{ width: `${(r.nb / total) * 100}%` }} /></span>
            <span>{r.nb} ({pourcent(r.nb, total)} %)</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Classement() {
  const [ordre, setOrdre] = useState<OrdreClassement>("meilleurs");
  const [limite, setLimite] = useState("10");
  const { lignes, chargement, erreur, recharger } = useClassementMedecins(ordre, Number(limite));
  const jamaisNotes = ordre === "sans_avis";
  const colonnes = [
    { titre: "Rang" }, { titre: "Médecin" }, { titre: "Note" }, { titre: "Avis", droite: true },
    ...(jamaisNotes ? [] : [{ titre: "Score pondéré", droite: true }]),
    { titre: "Sans réponse", droite: true }, { titre: "Conclusion", droite: true },
  ];

  return (
    <Carte titre="Classement des médecins" description={ORDRES.find((o) => o.cle === ordre)!.aide} corps={false}>
      <div className="vt-filtres">
        <Segments libelle="Classement" options={ORDRES} valeur={ordre} onChange={setOrdre} />
        <Segments libelle="Nombre de médecins" options={LIMITES} valeur={limite} onChange={setLimite} />
      </div>
      {erreur ? (
        <EtatErreur titre="Le classement n’a pas pu être lu" reessayer={recharger} />
      ) : !chargement && lignes.length === 0 ? (
        <EtatVide icone={Users} titre={jamaisNotes ? "Tous les médecins validés ont au moins un avis" : "Aucun médecin noté pour l’instant"} />
      ) : (
        <Tableau large legende="Classement des médecins" colonnes={colonnes}>
          {chargement ? <LignesAttente lignes={3} colonnes={colonnes.length} /> : lignes.map((m, i) => (
            <Ligne key={m.medecinId}>
              <Cellule titre="Rang"><b className="vt-fort">{i + 1}</b></Cellule>
              <Cellule genre="principale">
                <Link href={`/medecin/${m.medecinId}`} className="vt-lien">{m.nomComplet}</Link>
                <span className="vt-meta vt-bloc">{[m.specialite, m.ville].filter(Boolean).join(", ")}</span>
              </Cellule>
              <Cellule titre="Note">
                {m.nbAvis > 0
                  ? <span className="vt-note"><Star />{formatNote(m.noteMoyenne)}<span className="vt-cache"> sur 5</span></span>
                  : "—"}
              </Cellule>
              <Cellule genre="droite" titre="Avis">{m.nbAvis}</Cellule>
              {!jamaisNotes && <Cellule genre="droite" titre="Score pondéré">{formatNote(m.scorePondere)}</Cellule>}
              <Cellule genre="droite" titre="Sans réponse">
                {m.nbSansReponse > 0 ? <Statut ton="attente" icone={Clock}>{m.nbSansReponse}</Statut> : "—"}
              </Cellule>
              <Cellule genre="coin"><Conclusion ligne={m} ordre={ordre} /></Cellule>
            </Ligne>
          ))}
        </Tableau>
      )}
    </Carte>
  );
}

/** Récompensable, à accompagner, ou échantillon trop mince pour conclure. */
function Conclusion({ ligne, ordre }: { ligne: LigneClassement; ordre: OrdreClassement }) {
  if (ordre === "sans_avis") return <Statut ton="neutre">À relancer</Statut>;
  if (!ligne.eligibleRecompense) return <Statut ton="neutre">Trop peu d’avis</Statut>;
  if (ordre === "moins_bons") return <Statut ton="danger">À accompagner</Statut>;
  return <Statut ton="succes">Éligible</Statut>;
}
