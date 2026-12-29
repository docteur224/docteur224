"use client";

import { useState } from "react";
import MedecinShell from "@/components/medecin/MedecinShell";
import RepondreAvis from "@/components/medecin/RepondreAvis";
import { Etoiles } from "@/components/patient/Avis";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination, Statut,
} from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Ban, Lock, Pencil, Star } from "@/components/vitalis/icones";
import { useAvisRecus, type AvisMedecin } from "@/lib/avis";
import { MOIS_LONGS } from "@/lib/dates";
import { repartitionNotes } from "@/lib/donnees";
import { formatNote } from "@/lib/format";
import { useContextePro } from "@/lib/pro";

/*
 * Avis reçus, et réponses publiques. Réservé au médecin : la base ne rend les
 * avis qu'au titulaire du compte. La moyenne ne porte que sur les avis publiés,
 * comme celle de la fiche publique.
 */
const FILTRES: Record<"tous" | "sans-reponse" | "negatifs", (a: AvisMedecin) => boolean> = {
  tous: () => true,
  "sans-reponse": (a) => !a.reponseMedecin,
  negatifs: (a) => a.note <= 3,
};

function dateLisible(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MOIS_LONGS[d.getMonth()]} ${d.getFullYear()}`;
}

export default function AvisMedecinPage() {
  const { role } = useContextePro();
  return (
    <MedecinShell refondu>
      <EnTetePage
        titre="Avis et notes"
        description="Ce que vos patients retiennent de leurs consultations. Vos réponses s’affichent publiquement sur votre fiche."
      />
      {role === "assistant" ? (
        <Carte corps={false}>
          <EtatVide icone={Lock} titre="Réservé au médecin">
            Les avis des patients et les réponses publiques ne sont accessibles qu’au médecin titulaire du compte.
          </EtatVide>
        </Carte>
      ) : <AvisRecus />}
    </MedecinShell>
  );
}

function AvisRecus() {
  const { avis, chargement, erreur, recharger } = useAvisRecus();
  const [filtre, setFiltre] = useState<keyof typeof FILTRES>("tous");
  const [enReponse, setEnReponse] = useState<AvisMedecin | null>(null);
  const { moyenne, total, lignes } = repartitionNotes(avis.filter((a) => a.statut === "publie"));
  const p = usePagination(avis.filter(FILTRES[filtre]), 10);

  if (chargement) return <Carte><Attente hauteur={240} /></Carte>;
  if (erreur && avis.length === 0) {
    return <Carte corps={false}><EtatErreur titre="Les avis n’ont pas pu être chargés" reessayer={recharger} /></Carte>;
  }
  if (avis.length === 0) {
    return (
      <Carte corps={false}>
        <EtatVide icone={Star} titre="Aucun avis pour le moment">
          Vos patients pourront vous noter dès qu’une consultation sera marquée « honorée » dans votre agenda.
        </EtatVide>
      </Carte>
    );
  }
  return (
    <>
      {erreur && (
        <Message ton="attente" action={<Bouton onClick={recharger}>Réessayer</Bouton>}>La liste n’a pas pu être mise à jour.</Message>
      )}
      <Carte titre="Note moyenne" description={`${total} avis publié${total > 1 ? "s" : ""}`}>
        {total === 0 ? <p>Aucun avis publié : votre fiche n’affiche pas encore de note.</p> : (
          <div className="vt-synthese-avis">
            <p><b>{formatNote(moyenne)}</b><Etoiles note={Number(moyenne.toFixed(1))} /></p>
            <ul className="vt-pile-serree" aria-label="Répartition des avis publiés">
              {lignes.map((l) => (
                <li key={l.etoiles}>
                  <span>{l.etoiles} étoile{l.etoiles > 1 ? "s" : ""}</span>
                  <span className="vt-progression" aria-hidden="true"><span style={{ width: `${l.pourcentage}%` }} /></span>
                  <b className="vt-num">{l.nb}</b>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Carte>

      <Carte corps={false}>
        <div className="vt-filtres">
          <Segments
            libelle="Avis affichés" valeur={filtre}
            onChange={(f) => {
              setFiltre(f);
              p.setPage(0);
            }}
            options={[
              { cle: "tous", libelle: "Tous" },
              { cle: "sans-reponse", libelle: "Sans réponse", nombre: avis.filter(FILTRES["sans-reponse"]).length },
              { cle: "negatifs", libelle: "3 étoiles et moins" },
            ]}
          />
        </div>
        {p.total === 0 ? (
          <EtatVide icone={Star} titre="Aucun avis dans ce filtre">Changez de filtre pour voir les autres avis.</EtatVide>
        ) : (
          <ul className="vt-pieces">
            {p.tranche.map((a) => (
              <li key={a.id}>
                <div className="vt-piece-texte">
                  <div className="vt-rangee">
                    <h2 className="vt-fort">{a.auteur}</h2>
                    {a.statut === "rejete" && <Statut ton="danger" icone={Ban}>Masqué par la modération</Statut>}
                    {a.statut === "en_attente" && <Statut ton="attente">En vérification</Statut>}
                  </div>
                  <Etoiles note={a.note} />
                  <p className="vt-meta">
                    {dateLisible(a.creeLe)}{a.dateConsultation && ` · consultation du ${dateLisible(a.dateConsultation)}`}
                  </p>
                  {a.commentaire ? <p className="vt-texte-libre">{a.commentaire}</p> : <p className="vt-meta">Note sans commentaire.</p>}
                </div>
                {a.reponseMedecin && (
                  <div className="vt-reponse">
                    <p className="vt-fort">Votre réponse</p>
                    <p className="vt-texte-libre">{a.reponseMedecin}</p>
                    {a.reponseLe && <p className="vt-meta">{dateLisible(a.reponseLe)}</p>}
                  </div>
                )}
                <div className="vt-rangee">
                  <Bouton
                    icone={a.reponseMedecin ? Pencil : undefined} onClick={() => setEnReponse(a)}
                    aria-label={`${a.reponseMedecin ? "Modifier ma réponse" : "Répondre"} à l’avis de ${a.auteur} du ${dateLisible(a.creeLe)}`}
                  >
                    {a.reponseMedecin ? "Modifier ma réponse" : "Répondre"}
                  </Bouton>
                </div>
              </li>
            ))}
          </ul>
        )}
        <PiedPagination {...p} onPage={p.setPage} libelle="avis" />
      </Carte>
      {enReponse && <RepondreAvis avis={enReponse} onFermer={() => setEnReponse(null)} apres={recharger} />}
    </>
  );
}
