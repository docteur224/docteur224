"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { Allergies } from "@/components/medecin/fiche/BandeauAllergies";
import { Bouton, Message, Statut } from "@/components/vitalis/base";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Clock, Download, ExternalLink, TriangleAlert } from "@/components/vitalis/icones";
import { useVerrou } from "@/components/vitalis/verrou";
import { genererPdf, jourDe, libelleType, titreDocument, urlSignee, type DocumentPatient, type TypeDocument } from "@/lib/documents";
import { ouvrirDocument, urlTemporaire } from "@/lib/ouvrir-pdf";
import { estLigneMedicament } from "@/lib/prescription";

/*
 * Relecture d'une pièce du dossier, sans le quitter.
 *
 * Deux rappels qui ne sont pas décoratifs : les ALLERGIES, l'erreur que cet
 * écran doit empêcher ; et l'ANNULATION, avec son motif. Une ordonnance annulée
 * reste lisible, mais ne doit jamais passer pour valable.
 *
 * Les pièces d'avant la vérification en ligne, et les fichiers joints, n'ont pas
 * de code : on le dit plutôt que de laisser un vide.
 */

/** Découpe « Amlodipine 5 mg — 1 comprimé le matin » en deux colonnes. */
function enLignes(contenu: string): { nom: string; posologie: string }[] {
  return contenu
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((ligne) => {
      // Sans séparateur, la ligne reste entière : mieux vaut une ligne non
      // découpée qu'une posologie inventée.
      const coupe = /\s(?:—|–|:|·)\s/.exec(ligne);
      if (!coupe) return { nom: ligne, posologie: "" };
      return { nom: ligne.slice(0, coupe.index).trim(), posologie: ligne.slice(coupe.index + coupe[0].length).trim() };
    });
}

export default function ApercuDocument({ document: doc, patient, versions, destinataire, onFermer, onRelireAllergies }: {
  document: DocumentPatient;
  patient: { nom: string; age: number | null; ville: string; /** `null` = non lues. */ allergies: string[] | null };
  onRelireAllergies: () => Promise<void>;
  /** Versions précédentes de la même pièce, de la plus récente à la plus ancienne. */
  versions: DocumentPatient[];
  /** Pour composer le PDF d'une pièce rédigée en clair, sans fichier joint. */
  destinataire: { patientId?: string; procheId?: string } | null;
  onFermer: () => void;
}) {
  const verrou = useVerrou();
  const [enCours, setEnCours] = useState<"imprimer" | "pdf" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = titreDocument(doc);
  const options = doc.prescriptionOptions;

  // Ordonnance structurée : les lignes telles que prescrites. Sinon, le texte
  // libre découpé au mieux.
  const lignes = doc.prescription?.length
    ? doc.prescription.map((l) => ({
        nom: l.libelle,
        // Une ligne d'acte n'a pas de posologie.
        posologie: estLigneMedicament(l)
          ? [l.posologie, l.duree && `pendant ${l.duree}`, l.quantite && `Quantité : ${l.quantite}`].filter(Boolean).join(" · ") : "",
      }))
    : doc.contenu ? enLignes(doc.contenu) : [];

  /**
   * Le PDF, d'où qu'il vienne : le fichier déposé s'il existe, sinon celui que
   * le serveur recompose à partir du texte. Jamais d'URL publique : le bucket
   * reste privé.
   */
  async function adresseDuPdf(): Promise<{ url?: string; erreur?: string }> {
    if (doc.fichierPath) return urlSignee(doc.fichierPath);
    if (!destinataire || !doc.contenu) return { erreur: "Ce document n’a ni fichier ni contenu à imprimer." };
    const pdf = await genererPdf({ ...destinataire, type: doc.type as TypeDocument, titre, contenu: doc.contenu });
    return { url: pdf.fichier && urlTemporaire(pdf.fichier), erreur: pdf.erreur };
  }

  async function telecharger(): Promise<{ erreur?: string }> {
    const { url, erreur: echec } = await adresseDuPdf().catch((e: Error) => ({ url: undefined, erreur: e.message }));
    if (!url) return { erreur: echec ?? "Le fichier est introuvable." };
    const lien = window.document.createElement("a");
    lien.href = url;
    lien.download = `${titre.replace(/[^\w\s.\-]+/g, "").trim() || "document"}.pdf`.replace(/\s+/g, "-");
    // Pour un fichier déposé, l'adresse est d'un autre site : le navigateur
    // ignore `download` et, sans cible, on quitterait le dossier.
    lien.target = "_blank";
    lien.rel = "noopener noreferrer";
    window.document.body.appendChild(lien);
    lien.click();
    lien.remove();
    return {};
  }

  const lancer = (quoi: "imprimer" | "pdf", faire: () => Promise<{ erreur?: string }>) =>
    verrou(async () => {
      setErreur(null);
      setEnCours(quoi);
      const res = await faire();
      setEnCours(null);
      if (res.erreur) setErreur(lisible(res.erreur));
    });
  const ouvrir = (demander: () => Promise<{ url?: string; erreur?: string }>) =>
    lancer("imprimer", () => ouvrirDocument(demander, "Le fichier est introuvable."));

  return (
    <Fenetre
      titre={doc.version > 1 ? `${titre} (v${doc.version})` : titre} format="large" onFermer={onFermer}
      sousTitre={`${libelleType(doc.type)} · émis le ${jourDe(doc.creeLe)} · ${
        doc.origine === "patient" ? "envoyé par le patient" : doc.medecinNom
      }`}
      pied={
        <>
          {erreur && <div className="vt-pied-message"><Message ton="danger" annonce>{erreur}</Message></div>}
          <BoutonFermer>Fermer</BoutonFermer>
          <Bouton icone={Download} enCours={enCours === "pdf"} onClick={() => lancer("pdf", telecharger)}>Télécharger le PDF</Bouton>
          {/* L'impression part de la visionneuse du navigateur, qui sait composer les pages. */}
          <Bouton niveau="principal" icone={ExternalLink} enCours={enCours === "imprimer"} onClick={() => ouvrir(adresseDuPdf)}>Imprimer</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {doc.annuleLe && (
          <Message ton="danger" titre={`Document annulé le ${jourDe(doc.annuleLe)}`}>
            Motif : {doc.motifAnnulation}. Il n’est plus valable en pharmacie.
          </Message>
        )}
        <p>
          <span className="vt-meta">Patient : </span><b className="vt-fort">{patient.nom}</b>
          {patient.age !== null && `, ${patient.age} ans`}{patient.ville && ` · ${patient.ville}`}
        </p>
        <Allergies
          allergies={patient.allergies} consigne="Vérifiez-les avant de vous fier à ce document." onRelire={onRelireAllergies}
        />

        {/* Ce qui porte sur l'ordonnance entière et s'imprime EN TÊTE du PDF. */}
        {(options?.urgent || options?.jeun) && (
          <div className="vt-rangee">
            {options.urgent && <Statut ton="danger" icone={TriangleAlert}>Urgent</Statut>}
            {options.jeun && <Statut ton="attente" icone={Clock}>À jeun</Statut>}
          </div>
        )}
        {options?.renseignements && (
          <p className="vt-texte-libre"><b className="vt-fort">Renseignements cliniques : </b>{options.renseignements}</p>
        )}

        {lignes.length > 0 ? (
          <ul className="vt-relecture">
            {lignes.map((l, i) => (
              <li key={i}>
                <b className="vt-fort">{l.nom}</b>
                {l.posologie && <span>{l.posologie}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <Message>
            {doc.fichierPath
              ? "Cette pièce est un fichier joint, sans texte saisi : ouvrez-le avec « Imprimer » ou « Télécharger le PDF »."
              : "Document sans contenu."}
          </Message>
        )}

        <div className="vt-pile-serree">
          <p>
            <b className="vt-fort">{doc.medecinNom}</b>
            <span className="vt-meta"> · {doc.codeVerification ? "signé électroniquement, émis par Docteur 224" : "émis par Docteur 224"}</span>
          </p>
          {doc.codeVerification ? (
            <p>
              Code de vérification : <b className="vt-fort vt-num">{doc.codeVerification}</b>{" "}
              <a className="vt-lien" href={`/verifier/${doc.codeVerification}`} target="_blank" rel="noopener">Vérifier ce document</a>
            </p>
          ) : (
            <p className="vt-meta">
              Sans code de vérification : document antérieur à la vérification en ligne, ou fichier joint.
            </p>
          )}
        </div>

        {versions.length > 0 && (
          <details className="vt-details">
            <summary>
              {versions.length > 1 ? `Voir les ${versions.length} versions précédentes` : "Voir la version précédente"}
            </summary>
            <ul className="vt-relecture">
              {versions.map((v) => {
                const { fichierPath } = v;
                return (
                  <li key={v.id}>
                    <span><b className="vt-fort">v{v.version}</b> · {jourDe(v.creeLe)}</span>
                    {fichierPath && <Bouton petit aria-label={`Ouvrir la version ${v.version}`} onClick={() => ouvrir(() => urlSignee(fichierPath))}>Ouvrir</Bouton>}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>
    </Fenetre>
  );
}
