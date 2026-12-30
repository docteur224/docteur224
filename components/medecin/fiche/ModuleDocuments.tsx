"use client";

import { useState, type ReactNode } from "react";
import AdresserConfrere from "@/components/medecin/AdresserConfrere";
import AnnulerDocument from "@/components/medecin/AnnulerDocument";
import ApercuDocument from "@/components/medecin/ApercuDocument";
import DeposerDocument from "@/components/medecin/DeposerDocument";
import { Attente, Bouton, Carte, EtatErreur, EtatVide, Statut } from "@/components/vitalis/base";
import { Ban, Check, Pencil, Pill, Plus, Send } from "@/components/vitalis/icones";
import { calculerAge } from "@/lib/dates";
import { heureDe, jourDe, resumeDocument, structureDe, titreDocument, useMesDocuments, type DocumentPatient } from "@/lib/documents";
import type { ContexteFiche } from "./contexte";

/*
 * Ordonnances et documents d'un patient : remis par le médecin, reçus du
 * patient, partagés par un confrère.
 *
 *  - une pièce remise ne se supprime JAMAIS. Corriger crée une version, annuler
 *    la barre et exige un motif (migration 0063) ;
 *  - « le vôtre » se juge sur l'AUTEUR, pas sur le dossier : la RLS renvoie aussi
 *    les pièces d'un confrère que le patient a partagées, qui ne se modifient pas.
 *
 * Chaque section montre les pièces des 6 derniers mois par blocs de 5 ; les plus
 * anciennes restent au dossier, repliées derrière « Voir les anciennes ».
 */
const PAR_SECTION = 5;
const MOIS_ARCHIVE = 6;

/** Instant au-delà duquel une pièce est considérée « ancienne ». */
function seuilArchive(): number {
  const d = new Date();
  d.setMonth(d.getMonth() - MOIS_ARCHIVE);
  return d.getTime();
}

type Variante = "remis" | "recu" | "partage";
type Rendu = (d: DocumentPatient) => ReactNode;

function Pieces({ items, rendu }: { items: DocumentPatient[]; rendu: Rendu }) {
  const [tout, setTout] = useState(false);
  const reste = items.length - PAR_SECTION;
  return (
    <>
      <ul className="vt-pieces vt-pieces-trait vt-pieces-cote">{(tout ? items : items.slice(0, PAR_SECTION)).map(rendu)}</ul>
      {reste > 0 && (
        <div className="vt-carte-corps">
          <Bouton aria-expanded={tout} onClick={() => setTout((v) => !v)}>{tout ? "Voir moins" : reste > 1 ? `Voir les ${reste} de plus` : "Voir 1 de plus"}</Bouton>
        </div>
      )}
    </>
  );
}

/** Les pièces récentes d'abord, les anciennes repliées. */
function PiecesParAge({ items, rendu }: { items: DocumentPatient[]; rendu: Rendu }) {
  const [anciennesVisibles, setAnciennesVisibles] = useState(false);
  const [seuil] = useState(seuilArchive);
  const estRecente = (d: DocumentPatient) => new Date(d.creeLe).getTime() >= seuil;
  const recentes = items.filter(estRecente);
  const anciennes = items.filter((d) => !estRecente(d));
  return (
    <>
      {recentes.length > 0
        ? <Pieces items={recentes} rendu={rendu} />
        : <p className="vt-carte-corps vt-meta">Rien dans les 6 derniers mois.</p>}
      {anciennes.length > 0 && (
        <>
          <div className="vt-carte-corps">
            <Bouton aria-expanded={anciennesVisibles} onClick={() => setAnciennesVisibles((v) => !v)}>
              {anciennesVisibles ? "Masquer les anciennes"
                : anciennes.length > 1 ? `Voir les ${anciennes.length} anciennes · plus de 6 mois` : "Voir 1 ancienne · plus de 6 mois"}
            </Bouton>
          </div>
          {anciennesVisibles && <Pieces items={anciennes} rendu={rendu} />}
        </>
      )}
    </>
  );
}

function StatutPiece({ d, variante }: { d: DocumentPatient; variante: Variante }) {
  if (d.annuleLe) return <Statut ton="danger" icone={Ban}>Annulée</Statut>;
  if (d.version > 1) return <Statut ton="attente" icone={Pencil}>Corrigée · v{d.version}</Statut>;
  return variante === "remis" && <Statut ton="neutre" icone={Check}>Remise</Statut>;
}

function precision(d: DocumentPatient, variante: Variante): string {
  const jour = jourDe(d.creeLe);
  if (variante === "recu") return `Reçu le ${jour} · envoyé par le patient`;
  if (variante === "partage") return `${jour} · ${d.origine === "patient" ? "transmis par le patient" : `rédigé par ${d.medecinNom}`}`;
  const heure = heureDe(d.creeLe);
  const resume = structureDe(d.type) ? resumeDocument(d) : "";
  return `Émise le ${jour}${heure && ` à ${heure}`}${d.annuleLe ? ` · annulée, motif : ${d.motifAnnulation}` : resume && ` · ${resume}`}`;
}

export default function ModuleDocuments({ ctx }: { ctx: ContexteFiche }) {
  const { cle, pour, dossier, nomComplet, medecinId, medecin, annoncer, relireInfos } = ctx;
  const allergies = dossier?.infos?.allergies ?? null;
  // Une fiche sans compte n'a pas d'espace patient, donc aucun document.
  // `toutesVersions` : l'aperçu propose de rouvrir les versions précédentes.
  const lecture = useMesDocuments(pour ?? { patientId: "aucun" }, { toutesVersions: true });
  const chargement = !!pour && lecture.chargement;
  const erreur = !!pour && lecture.erreur;
  const documents = pour ? lecture.documents : [];

  const [apercu, setApercu] = useState<DocumentPatient | null>(null);
  const [aAnnuler, setAAnnuler] = useState<DocumentPatient | null>(null);
  const [adressage, setAdressage] = useState(false);
  /** `n` renouvelle la fenêtre pour un autre document. */
  const [depot, setDepot] = useState<{ n: number; document?: DocumentPatient } | null>(null);

  /** Après toute écriture : la liste ET le compteur de l'onglet se rechargent. */
  const apresEcriture = (message: string) => {
    lecture.recharger();
    ctx.signalerChangement("documents");
    annoncer(message);
  };

  // Seules les versions EN COURS sont listées.
  const enCours = documents.filter((d) => !d.remplaceParId);
  const estMoi = (d: DocumentPatient) => d.medecinId === medecinId;
  const remis = enCours.filter((d) => d.origine === "medecin" && estMoi(d));
  const recus = enCours.filter((d) => d.origine === "patient" && estMoi(d));
  const partages = enCours.filter((d) => !estMoi(d));
  const lu = !chargement && !erreur;

  /** Les versions antérieures d'une pièce, de la plus récente à la plus ancienne. */
  const versionsDe = (d: DocumentPatient) => {
    const racine = d.documentParentId ?? d.id;
    return documents
      .filter((x) => x.id !== d.id && (x.documentParentId ?? x.id) === racine)
      .sort((a, b) => b.version - a.version);
  };

  const piece = (variante: Variante) => function Piece(d: DocumentPatient) {
    const titre = titreDocument(d);
    return (
      <li key={d.id}>
        <div className="vt-piece-texte">
          <div className="vt-rangee">
            <b className={`vt-fort vt-coupe${d.annuleLe ? " vt-barre-texte" : ""}`}>{titre}</b>
            <StatutPiece d={d} variante={variante} />
          </div>
          <p className="vt-meta">{precision(d, variante)}</p>
        </div>
        <div className="vt-rangee" role="group" aria-label={`Actions, ${titre}`}>
          <Bouton onClick={() => setApercu(d)}>Ouvrir</Bouton>
          {variante === "remis" && !d.annuleLe && (
            <>
              <Bouton icone={Pencil} onClick={() => setDepot({ n: 0, document: d })}>Corriger</Bouton>
              <Bouton icone={Ban} className="vt-texte-danger" onClick={() => setAAnnuler(d)}>Annuler</Bouton>
            </>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="vt-pile">
      <Carte
        titre={lu ? `Documents remis (${remis.length})` : "Documents remis"} corps={false}
        action={pour && (
          <div className="vt-rangee">
            <Bouton icone={Send} onClick={() => setAdressage(true)}>Adresser à un confrère</Bouton>
            <Bouton niveau="principal" icone={Plus} onClick={() => setDepot({ n: 0 })}>Nouveau document</Bouton>
          </div>
        )}
      >
        {!pour ? (
          <p className="vt-carte-corps vt-meta">Fiche créée au cabinet : ce patient n’a pas d’espace où consulter un document.</p>
        ) : chargement ? (
          <div className="vt-carte-corps vt-pile"><Attente hauteur={64} /><Attente hauteur={64} /></div>
        ) : erreur ? (
          <EtatErreur titre="Les documents du dossier n’ont pas pu être lus" reessayer={lecture.recharger} />
        ) : remis.length === 0 ? (
          <EtatVide icone={Pill} titre="Aucun document remis pour l’instant">
            « Nouveau document » génère une ordonnance à votre en-tête ou joint une pièce existante.
          </EtatVide>
        ) : (
          <PiecesParAge items={remis} rendu={piece("remis")} />
        )}
      </Carte>

      {lu && (
        <Carte titre={`Reçus du patient (${recus.length})`} corps={false}>
          {recus.length === 0 ? (
            <p className="vt-carte-corps vt-meta">
              Rien pour l’instant. Le patient peut vous transmettre un résultat d’analyse depuis son espace.
            </p>
          ) : (
            <PiecesParAge items={recus} rendu={piece("recu")} />
          )}
        </Carte>
      )}

      {partages.length > 0 && (
        <Carte
          titre={`Partagés par un confrère (${partages.length})`} corps={false}
          description="Le patient a donné accès à des documents rédigés ou reçus par un autre médecin. Vous pouvez les lire, pas les modifier."
        >
          <PiecesParAge items={partages} rendu={piece("partage")} />
        </Carte>
      )}

      {depot && (
        <DeposerDocument
          key={depot.n} cle={cle} nomPatient={nomComplet} medecin={medecin} document={depot.document}
          patient={dossier ? { allergies, naissance: dossier.dateNaissance, genre: dossier.genre } : undefined}
          onRelireAllergies={relireInfos} onFermer={() => setDepot(null)} onAutre={() => setDepot({ n: depot.n + 1 })} apres={apresEcriture}
        />
      )}
      {adressage && (
        // Les pièces que ce médecin a le droit de joindre : ses dépôts et ce que le patient lui a adressé.
        <AdresserConfrere
          cle={cle} nomPatient={nomComplet} documents={lu ? [...remis, ...recus] : null} onFermer={() => setAdressage(false)} apres={apresEcriture}
        />
      )}
      {apercu && dossier && (
        <ApercuDocument
          document={apercu} versions={versionsDe(apercu)} destinataire={pour ?? null}
          patient={{
            nom: nomComplet, age: dossier.dateNaissance ? calculerAge(dossier.dateNaissance) : null, ville: dossier.ville, allergies,
          }}
          onRelireAllergies={relireInfos} onFermer={() => setApercu(null)}
        />
      )}
      {aAnnuler && (
        <AnnulerDocument
          document={aAnnuler} onFermer={() => setAAnnuler(null)}
          onAnnule={() => {
            setAAnnuler(null);
            apresEcriture("Document annulé : il reste au dossier, barré, avec son motif.");
          }}
        />
      )}
    </div>
  );
}
