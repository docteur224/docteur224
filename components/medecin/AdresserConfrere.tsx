"use client";

import { useEffect, useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { useSaisieEnCours } from "@/components/medecin/fiche/contexte";
import { Bouton, EtatErreur, Message } from "@/components/vitalis/base";
import { Champ, Choix, Recherche, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { useVerrou } from "@/components/vitalis/verrou";
import { jourDe, libelleType, titreDocument, type DocumentPatient } from "@/lib/documents";
import { envoyerTransmission, useConfreres, type NiveauUrgence } from "@/lib/transmissions";

const URGENCES: { valeur: NiveauUrgence; libelle: string; aide: string }[] = [
  { valeur: "normale", libelle: "Normale", aide: "orientation habituelle" },
  { valeur: "prioritaire", libelle: "Prioritaire", aide: "le confrère est alerté comme tel" },
];

/**
 * Adresse le dossier d'un patient à un confrère : destinataire, motif, pièces.
 * Le seul point bloquant est l'attestation de consentement : la base refuse
 * l'insertion sans elle, ce n'est pas une case décorative.
 */
export default function AdresserConfrere({ cle, nomPatient, documents, onFermer, apres }: {
  /** « c-<uuid> » ou « p-<uuid> », tel que fourni par la liste des patients. */
  cle: string;
  nomPatient: string;
  /** Pièces du dossier proposées à la transmission ; `null` : elles n'ont pas pu être lues. */
  documents: DocumentPatient[] | null;
  onFermer: () => void;
  apres: (message: string) => void;
}) {
  const verrou = useVerrou();
  const [saisie, setSaisie] = useState("");
  const [recherche, setRecherche] = useState("");
  const [destinataire, setDestinataire] = useState<{ id: string; nom: string } | null>(null);
  const [motif, setMotif] = useState("");
  const [note, setNote] = useState("");
  const [urgence, setUrgence] = useState<NiveauUrgence>("normale");
  const [jointes, setJointes] = useState<string[]>([]);
  const [consentement, setConsentement] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  /** Partie, mais sans ses pièces : la renvoyer ferait un doublon. */
  const [partielle, setPartielle] = useState(false);
  const { confreres, chargement, erreur: illisibles, recharger } = useConfreres(recherche);

  const [prefixe, id] = [cle.slice(0, 1), cle.slice(2)];
  const valide = !!destinataire && motif.trim() !== "" && consentement;
  const modifiee = !partielle && !!(destinataire || motif.trim() || note.trim() || jointes.length);
  useSaisieEnCours(modifiee);

  // Frappe temporisée : une requête par lettre saturerait la base.
  useEffect(() => {
    const minuteur = setTimeout(() => setRecherche(saisie.trim()), 300);
    return () => clearTimeout(minuteur);
  }, [saisie]);

  async function envoyer() {
    if (!destinataire || !valide) return;
    setErreur(null);
    setEnCours(true);
    const res = await envoyerTransmission({
      destinataireId: destinataire.id, ...(prefixe === "c" ? { patientId: id } : { procheId: id }), motif, note, urgence, documents: jointes,
    }).catch((e: Error): { erreur?: string; partielle?: boolean } => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) {
      setErreur(res.partielle ? res.erreur : lisible(res.erreur));
      return setPartielle(!!res.partielle);
    }
    apres(`Dossier transmis à ${destinataire.nom} : le patient en est informé.`);
    onFermer();
  }

  return (
    <Fenetre
      titre="Adresser à un confrère" sousTitre={`Dossier de ${nomPatient}`} format="large"
      modifiee={modifiee} bloquee={enCours} onFermer={onFermer}
      pied={
        <>
          {erreur && <div className="vt-pied-message"><Message ton="danger" annonce>{erreur}</Message></div>}
          <BoutonFermer disabled={enCours}>Fermer</BoutonFermer>
          {!partielle && (
            <Bouton niveau="principal" enCours={enCours} disabled={!valide} onClick={() => verrou(envoyer)}>Transmettre le dossier</Bouton>
          )}
        </>
      }
    >
      <fieldset className="vt-pile" disabled={enCours || partielle}>
        <div className="vt-pile-serree vt-destinataire" role="group" aria-label="Confrère destinataire">
          <p className="vt-legende">Confrère destinataire <span aria-hidden="true">*</span></p>
          {destinataire ? (
            <div className="vt-rangee vt-encadre">
              <b className="vt-ligne-texte vt-fort vt-coupe">{destinataire.nom}</b>
              <Bouton petit niveau="tertiaire" onClick={() => setDestinataire(null)}>Changer</Bouton>
            </div>
          ) : (
            <>
              <Recherche libelle="Nom, spécialité ou établissement" valeur={saisie} onChange={setSaisie} />
              {illisibles ? <EtatErreur titre="Les confrères n’ont pas pu être lus" reessayer={recharger} />
                : chargement ? <p className="vt-meta" role="status">Recherche…</p>
                : confreres.length === 0 ? <p className="vt-meta" role="status">Aucun confrère ne correspond.</p>
                : (
                  <ul className="vt-suggestions" aria-label="Confrères">
                    {confreres.map((c) => (
                      <li key={c.id}>
                        <button type="button" className="vt-menu-entree" onClick={() => setDestinataire({ id: c.id, nom: c.nom })}>
                          <span className="vt-coupe">
                            <span className="vt-bloc">{c.nom}</span>
                            <span className="vt-bloc vt-meta">{[c.specialite, c.etablissement, c.ville].filter(Boolean).join(" · ")}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
            </>
          )}
        </div>

        <Champ
          libelle="Motif de l’adressage" required placeholder="Avis ophtalmologique : suspicion de rétinopathie" value={motif}
          onChange={(e) => setMotif(e.target.value)}
        />
        <ZoneTexte
          libelle="Courrier confraternel" rows={5} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder={"Chère consœur, cher confrère,\n\nJe vous adresse ce patient pour…\n\nAntécédents notables :\nTraitement en cours :"}
        />
        <div className="vt-pile-serree" role="radiogroup" aria-label="Urgence">
          <p className="vt-legende">Urgence</p>
          {URGENCES.map((u) => (
            <Choix key={u.valeur} type="radio" name="urgence" checked={urgence === u.valeur} onChange={() => setUrgence(u.valeur)}>
              {u.libelle} <span className="vt-meta">({u.aide})</span>
            </Choix>
          ))}
        </div>

        <div className="vt-pile-serree" role="group" aria-label="Pièces du dossier à joindre">
          <p className="vt-legende">Pièces du dossier à joindre{documents && ` (${jointes.length} sur ${documents.length})`}</p>
          {!documents ? (
            <Message ton="attente">Les documents du dossier n’ont pas pu être lus : aucune pièce ne peut être jointe pour l’instant.</Message>
          ) : documents.length === 0 ? (
            <p className="vt-meta">Aucun document dans ce dossier. Le confrère recevra le motif et votre courrier.</p>
          ) : (
            <ul className="vt-suggestions vt-cases">
              {documents.map((d) => (
                <li key={d.id}>
                  <Choix
                    checked={jointes.includes(d.id)}
                    onChange={() => setJointes((j) => (j.includes(d.id) ? j.filter((x) => x !== d.id) : [...j, d.id]))}
                  >
                    <span className="vt-bloc vt-fort">{titreDocument(d)}</span>
                    <span className="vt-bloc vt-meta">
                      {[
                        libelleType(d.type), jourDe(d.creeLe), d.origine === "patient" && "envoyé par le patient", d.annuleLe && "annulé",
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </Choix>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="vt-message vt-ton-attente">
          <Choix checked={consentement} onChange={(e) => setConsentement(e.target.checked)}>
            J’atteste avoir informé {nomPatient} de cette transmission et recueilli son accord. Cette attestation est enregistrée avec la
            transmission.
          </Choix>
        </div>
        <p className="vt-meta">
          Le patient est prévenu immédiatement et peut retirer cet accès à tout moment. Vous le pouvez également. Le contenu de la
          transmission n’est plus modifiable une fois envoyée.
        </p>
      </fieldset>
    </Fenetre>
  );
}
