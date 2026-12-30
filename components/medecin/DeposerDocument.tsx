"use client";

import { useRef, useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { Allergies } from "@/components/medecin/fiche/BandeauAllergies";
import { useSaisieEnCours } from "@/components/medecin/fiche/contexte";
import ChampsCertificat, { champsInitiaux, texteModele, type BaseModele } from "@/components/medecin/ordonnance/ChampsCertificat";
import EditeurActes from "@/components/medecin/ordonnance/EditeurActes";
import EditeurPrescription, { compterAlertes } from "@/components/medecin/ordonnance/EditeurPrescription";
import Signature from "@/components/medecin/profil/Signature";
import { Bouton, EtatVide, Message } from "@/components/vitalis/base";
import { Champ, Liste, Segments, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { CircleCheck, Eye, FileText, Plus, Upload, X } from "@/components/vitalis/icones";
import { useVerrou } from "@/components/vitalis/verrou";
import {
  corrigerDocument, deposerDocument, domaineActeDe, estFeminin, genererPdf, libelleType, structureDe, titreAutoDe, titreAutoDuJour,
  TYPES_DOCUMENT, type DocumentPatient, type TypeDocument,
} from "@/lib/documents";
import { useSignature } from "@/lib/medicaments";
import { ouvrirDocument, urlTemporaire } from "@/lib/ouvrir-pdf";
import { LIGNE_VIDE, ligneRemplie, problemePrescription, texteOrdonnance, type LignePrescription } from "@/lib/prescription";
import {
  LIGNE_ACTE_VIDE, ligneActeRemplie, optionsEnBase, problemeActes, texteOrdonnanceActes, type LigneActe, type OptionsActes,
} from "@/lib/prescription-actes";

/*
 * Remise (ou correction) d'un document, depuis l'espace médecin.
 *
 * Deux façons de produire la pièce :
 *  - « Générer » (défaut) : le serveur compose un PDF à l'en-tête du praticien,
 *    avec sa signature électronique et un code + QR de vérification (migration
 *    0065). Selon le type : éditeur structuré pour une ordonnance, modèle
 *    pré-rempli pour un certificat ou un arrêt, texte libre sinon ;
 *  - « Joindre un fichier » : un PDF ou une image produits ailleurs, sans QR :
 *    on ne certifie pas une pièce qu'on n'a pas composée.
 *
 * Corriger ne réécrit pas la ligne : la base crée une version suivante, avec
 * son PROPRE code de vérification. Le QR de la précédente répondra désormais
 * « corrigé ».
 *
 * La fenêtre se monte pour s'ouvrir : son état de départ vient du document.
 */

type Mode = "generer" | "fichier";
const MODES = [{ cle: "generer", libelle: "Générer" }, { cle: "fichier", libelle: "Joindre un fichier" }] as const;

/** Les remarques d'une ordonnance structurée vivent en fin de texte. */
const remarquesDe = (contenu: string | null) => contenu?.match(/\n?\n?Remarques : ([\s\S]*)$/)?.[1]?.trim() ?? "";

const estCertificat = (t: TypeDocument): t is "certificat" | "arret_travail" => t === "certificat" || t === "arret_travail";

interface Saisie {
  type: TypeDocument;
  titre: string;
  contenu: string;
  lignes: LignePrescription[];
  lignesActes: LigneActe[];
  options: OptionsActes;
  remarques: string;
}

/** Les lignes relues suivent la structure du type : une ordonnance de biologie ne se recharge pas dans l'éditeur des médicaments. */
function saisieDepart(doc?: DocumentPatient): Saisie {
  const structure = doc?.prescription?.length ? structureDe(doc.type) : null;
  return {
    type: (doc?.type ?? "ordonnance") as TypeDocument,
    titre: doc?.titre ?? "",
    contenu: doc?.contenu ?? "",
    lignes: structure === "medicament"
      ? (doc!.prescription as LignePrescription[]).map((l) => ({ ...LIGNE_VIDE, ...l })) : [{ ...LIGNE_VIDE }],
    lignesActes: structure === "acte"
      ? (doc!.prescription as LigneActe[]).map((l) => ({ ...LIGNE_ACTE_VIDE, ...l })) : [{ ...LIGNE_ACTE_VIDE }],
    options: doc?.prescriptionOptions ?? {},
    remarques: structure === "medicament" ? remarquesDe(doc!.contenu) : "",
  };
}

export default function DeposerDocument({ cle, nomPatient, patient, onRelireAllergies, medecin, document: aModifier, onFermer, onAutre, apres }: {
  /** « c-<uuid> » ou « p-<uuid> », tel que fourni par la liste des patients. */
  cle: string;
  nomPatient: string;
  /**
   * Ce que l'ordonnance et les certificats ont besoin de savoir du patient.
   * Absent tant que le dossier se lit ; `allergies` à `null` si sa lecture a échoué.
   */
  patient?: { allergies: string[] | null; naissance: string | null; genre: string | null };
  onRelireAllergies: () => Promise<void>;
  /** Le praticien, pour pré-remplir les certificats. */
  medecin: { nom: string; specialite: string } | null;
  /** Fourni = correction d'un document existant plutôt que nouveau dépôt. */
  document?: DocumentPatient;
  onFermer: () => void;
  /** Repart d'une fenêtre neuve, pour un autre document du même patient. */
  onAutre: () => void;
  apres: (message: string) => void;
}) {
  const verrou = useVerrou();
  const choixFichier = useRef<HTMLInputElement>(null);
  const [saisie, setSaisie] = useState<Saisie>(() => saisieDepart(aModifier));
  /** Dernier état que le médecin n'a pas encore touché. */
  const [depart, setDepart] = useState(() => JSON.stringify(saisie));
  // Une pièce rédigée en clair se recompose ; un scan se remplace.
  const [mode, setMode] = useState<Mode>(aModifier && !aModifier.contenu ? "fichier" : "generer");
  const [fichier, setFichier] = useState<File | null>(null);
  const [confirmationAllergie, setConfirmationAllergie] = useState(false);
  const [nouveauType, setNouveauType] = useState<TypeDocument | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [apercuEnCours, setApercuEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [remis, setRemis] = useState<{ code: string | null } | null>(null);
  const [revisionSignature, setRevisionSignature] = useState(0);
  const [signatureOuverte, setSignatureOuverte] = useState(false);
  const [signatureTracee, setSignatureTracee] = useState(false);
  const signature = useSignature(revisionSignature);

  const { type, lignes, lignesActes, options, remarques } = saisie;
  const changer = (champs: Partial<Saisie>) => setSaisie((s) => ({ ...s, ...champs }));
  const modifiee = !remis && (JSON.stringify(saisie) !== depart || !!fichier || signatureTracee);
  useSaisieEnCours(modifiee);

  const [prefixe, id] = [cle.slice(0, 1), cle.slice(2)];
  const destinataire = prefixe === "c" ? { patientId: id } : { procheId: id };
  const allergies = patient?.allergies;

  /* L'éditeur structuré du type choisi, sauf pour corriger une ordonnance
     d'avant, tapée en texte libre : elle se corrige comme elle a été écrite. */
  const ancienneLibre = !!aModifier?.contenu && !aModifier.prescription?.length;
  const structure = mode === "generer" && !ancienneLibre ? structureDe(type) : null;
  const actes = structure === "acte";

  /* Une ordonnance ne se titre pas à la main : « Ordonnance du JJ/MM/AAAA ». */
  const titreAuto = titreAutoDe(type) !== null;
  const titre = titreAuto ? titreAutoDuJour(type) : saisie.titre;
  const contenu = actes ? texteOrdonnanceActes(lignesActes, options) : structure ? texteOrdonnance(lignes, remarques) : saisie.contenu;

  const domaineActe = domaineActeDe(type) ?? "biologie";
  const probleme = actes ? problemeActes(lignesActes, domaineActe, options) : structure ? problemePrescription(lignes) : null;
  // L'alerte allergie ne vaut que pour les médicaments : on ne compare pas
  // une allergie déclarée à une analyse de sang.
  const nbAlertes = structure === "medicament" ? compterAlertes(lignes, allergies ?? []) : 0;
  // Sans les allergies, l'alerte ne peut pas se déclencher : on n'émet pas.
  const allergiesInconnues = structure === "medicament" && !allergies;
  const valide =
    titre.trim() !== "" && (mode === "fichier" || (structure ? probleme === null : contenu.trim() !== "")) &&
    !allergiesInconnues && (nbAlertes === 0 || confirmationAllergie);

  // Le motif du refus ne s'affiche qu'une fois la saisie commencée : sur un
  // formulaire encore vide, ce serait un reproche avant la faute.
  const commencee = actes ? lignesActes.some(ligneActeRemplie) : lignes.some(ligneRemplie);
  const avertissement = !structure || !commencee ? null
    : nbAlertes > 0 && !confirmationAllergie ? "Allergie déclarée : confirmez la prescription pour l’émettre."
      : probleme ?? (allergiesInconnues ? "Les allergies du patient ne sont pas lues : l’ordonnance ne peut pas être émise." : null);

  const baseModele: BaseModele = {
    medecin: medecin?.nom ?? "Le médecin", specialite: medecin?.specialite ?? "",
    patient: nomPatient, naissance: patient?.naissance ?? null, genre: patient?.genre ?? null,
  };

  function appliquerType(nouveau: TypeDocument) {
    // Un certificat ou un arrêt de travail part de son modèle, pré-rempli.
    const modele = estCertificat(nouveau) ? texteModele(baseModele, champsInitiaux(nouveau)) : null;
    const suivante = { ...saisie, type: nouveau, titre: modele?.titre ?? "", contenu: modele?.texte ?? saisie.contenu };
    if (!modifiee) setDepart(JSON.stringify(suivante));
    setSaisie(suivante);
    setErreur(null);
  }
  function choisirType(nouveau: TypeDocument) {
    // Le modèle remplace le texte : le demander si quelque chose y a été écrit.
    if (estCertificat(nouveau) && modifiee && saisie.contenu.trim()) setNouveauType(nouveau);
    else appliquerType(nouveau);
  }

  /** Ouvre le PDF composé sans rien enregistrer : le médecin se relit. */
  async function apercu() {
    setErreur(null);
    setApercuEnCours(true);
    const res = await ouvrirDocument(async () => {
      const pdf = await genererPdf({ ...destinataire, type, titre, contenu }, "apercu");
      return { url: pdf.fichier && urlTemporaire(pdf.fichier), erreur: pdf.erreur };
    }, "L’aperçu n’a pas pu être composé. Réessayez.");
    setApercuEnCours(false);
    if (res.erreur) setErreur(res.erreur);
  }

  async function emettre(): Promise<{ erreur?: string; code?: string | null }> {
    let piece = mode === "fichier" ? fichier : null;
    let code: string | null = null;
    if (mode === "generer") {
      // Mode « final » : le serveur tire le code de vérification et l'imprime.
      const pdf = await genererPdf({ ...destinataire, type, titre, contenu }, "final");
      if (pdf.erreur || !pdf.fichier) return { erreur: pdf.erreur ?? "Le PDF n’a pas pu être composé. Réessayez." };
      piece = pdf.fichier;
      code = pdf.code ?? null;
    }
    const prescription = actes ? lignesActes.filter(ligneActeRemplie) : structure ? lignes.filter(ligneRemplie) : null;
    const res = aModifier
      ? await corrigerDocument(aModifier.id, {
          titre, contenu, fichier: piece, prescription, codeVerification: code,
          // Sans nouveau fichier, la version reprend celui de la précédente :
          // l'ancien n'est PAS retiré du bucket, il appartient maintenant à la
          // v(n-1), qu'on doit pouvoir rouvrir.
          fichierActuel: aModifier.fichierPath, fichierNomActuel: aModifier.fichierNom,
          // Objet VIDE et non `null` quand tout est décoché : pour la base,
          // `null` veut dire « reconduis celles d'avant », ce qui empêcherait
          // de retirer un « urgent » posé par erreur.
          prescriptionOptions: actes ? (optionsEnBase(options) ?? {}) : null,
        })
      : await deposerDocument({
          ...destinataire, type, titre, contenu, fichier: piece, origine: "medecin", prescription, codeVerification: code,
          prescriptionOptions: actes ? optionsEnBase(options) : null,
        });
    return { ...res, code };
  }

  async function envoyer() {
    setErreur(null);
    setEnCours(true);
    const res = await emettre().catch((e: Error): { erreur: string; code?: null } => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    if (aModifier) {
      apres(`Version ${aModifier.version + 1} créée : la précédente reste au dossier.`);
      return onFermer();
    }
    // La fenêtre reste ouverte sur la confirmation : refermer aussitôt
    // laisserait le médecin sans preuve que le document est bien parti.
    setRemis({ code: res.code ?? null });
    apres("Document remis.");
  }

  if (remis) {
    return (
      <Fenetre
        titre="Document remis" sousTitre={nomPatient} onFermer={onFermer}
        pied={
          <>
            <Bouton icone={Plus} onClick={onAutre}>Remettre un autre document</Bouton>
            <BoutonFermer niveau="principal">Fermer</BoutonFermer>
          </>
        }
      >
        <div role="status">
          <EtatVide icone={CircleCheck} titre={`${libelleType(type)} remis${estFeminin(type) ? "e" : ""} à ${nomPatient}`}>
            {remis.code && <>Code de vérification : <b className="vt-fort vt-num">{remis.code}</b></>}
          </EtatVide>
        </div>
      </Fenetre>
    );
  }

  const nomFichier = fichier?.name ?? aModifier?.fichierNom;
  return (
    <Fenetre
      titre={aModifier ? "Corriger le document" : "Remettre un document"} sousTitre={nomPatient} format="large"
      className={structure || estCertificat(type) ? "vt-modale-redaction" : undefined}
      modifiee={modifiee} bloquee={enCours} onFermer={onFermer}
      pied={
        <>
          {(erreur || avertissement) && (
            <div className="vt-pied-message"><Message ton="danger" annonce>{erreur ?? avertissement}</Message></div>
          )}
          <BoutonFermer disabled={enCours}>Fermer</BoutonFermer>
          {mode === "generer" && (
            <Bouton icone={Eye} enCours={apercuEnCours} disabled={!valide || enCours} onClick={() => verrou(apercu)}>Aperçu du PDF</Bouton>
          )}
          <Bouton niveau="principal" enCours={enCours} disabled={!valide || apercuEnCours} onClick={() => verrou(envoyer)}>
            {aModifier ? "Enregistrer la correction" : "Émettre et remettre"}
          </Bouton>
        </>
      }
    >
      {/* Rien ne se modifie pendant l'envoi : la pièce émise est celle qu'on lit. */}
      <fieldset className="vt-pile" disabled={enCours}>
        <div>
          <Segments
            libelle="Comment produire le document" options={MODES} valeur={mode}
            onChange={(m) => {
              setMode(m);
              setErreur(null);
            }}
          />
        </div>

        {/* Le type ne se change pas en correction : la v2 d'une ordonnance reste une ordonnance. */}
        {aModifier ? (
          <p><b className="vt-fort">{libelleType(type)}</b> · version {aModifier.version + 1} à créer</p>
        ) : (
          <Liste libelle="Type" value={type} onChange={(e) => choisirType(e.target.value as TypeDocument)}>
            {TYPES_DOCUMENT.map((t) => <option key={t.valeur} value={t.valeur}>{t.libelle}</option>)}
          </Liste>
        )}

        {titreAuto
          ? <p>Titre automatique : <b className="vt-fort">{titre}</b></p>
          : <Champ libelle="Titre" required placeholder="Bilan lipidique" value={saisie.titre} onChange={(e) => changer({ titre: e.target.value })} />}

        {mode === "generer" && estCertificat(type) && !aModifier && (
          <ChampsCertificat
            key={type} type={type} base={baseModele} onRemplir={(m) => changer({ titre: m.titre, contenu: m.texte })}
          />
        )}

        {actes ? (
          <EditeurActes
            key={domaineActe} domaine={domaineActe} lignes={lignesActes} onLignes={(l) => changer({ lignesActes: l })}
            options={options} onOptions={(o) => changer({ options: o })}
          />
        ) : structure ? (
          <EditeurPrescription
            lignes={lignes} onLignes={(l) => changer({ lignes: l })} remarques={remarques} onRemarques={(r) => changer({ remarques: r })}
            allergies={allergies} onRelireAllergies={onRelireAllergies}
            confirmationAllergie={confirmationAllergie} onConfirmationAllergie={setConfirmationAllergie}
          />
        ) : (
          <>
            {ancienneLibre && mode === "generer" && structureDe(type) === "medicament" && (
              <>
                <Allergies allergies={allergies} consigne="Vérifiez-les avant de corriger cette ordonnance." onRelire={onRelireAllergies} />
                <Message ton="attente" titre="Allergies non vérifiées automatiquement">
                  Cette ordonnance a été écrite en texte libre : aucun médicament n’est comparé aux allergies du patient.
                </Message>
              </>
            )}
            <ZoneTexte
              libelle="Contenu" required={mode === "generer"} aide={mode === "fichier" ? "Visible par le patient." : undefined}
              rows={estCertificat(type) ? 9 : 6} placeholder="Compte rendu, résultat, conclusions…"
              value={saisie.contenu} onChange={(e) => changer({ contenu: e.target.value })}
            />
          </>
        )}

        {mode === "generer" ? (
          <div className="vt-pile-serree">
            {signature.erreur ? (
              <Message ton="attente" action={<Bouton petit onClick={() => setRevisionSignature((r) => r + 1)}>Réessayer</Bouton>}>
                Votre signature n’a pas pu être lue. Vérifiez avec « Aperçu » qu’elle figure sur le PDF.
              </Message>
            ) : !signature.chargement && (
              <Message ton={signature.signature ? "succes" : "attente"}>
                {signature.signature
                  ? "Votre signature électronique et un QR de vérification seront apposés sur le PDF."
                  : "Aucune signature enregistrée : le PDF portera un QR de vérification et la mention « signature non enregistrée »."}
              </Message>
            )}
            <div>
              <Bouton
                petit niveau="tertiaire" aria-expanded={signatureOuverte}
                onClick={() => {
                  setSignatureOuverte((o) => !o);
                  setSignatureTracee(false);
                }}
              >
                {signatureOuverte ? "Masquer ma signature" : signature.signature ? "Voir ma signature" : "Créer ma signature"}
              </Bouton>
            </div>
            {signatureOuverte && (
              <Signature
                onModifie={setSignatureTracee}
                envoyer={async (envoi) => {
                  const res = await envoi().catch((e: Error) => ({ erreur: e.message }));
                  if (res.erreur) return lisible(res.erreur);
                  setRevisionSignature((r) => r + 1);
                }}
              />
            )}
          </div>
        ) : (
          <div>
            <input
              ref={choixFichier} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden onChange={(e) => setFichier(e.target.files?.[0] ?? null)}
            />
            <div className="vt-rangee">
              {nomFichier && <span className="vt-avec-icone vt-coupable"><FileText taille={16} />{nomFichier}</span>}
              <Bouton icone={Upload} onClick={() => choixFichier.current?.click()}>{nomFichier ? "Remplacer" : "Choisir un fichier"}</Bouton>
              {fichier && (
                <Bouton
                  petit niveau="tertiaire" icone={X}
                  onClick={() => {
                    setFichier(null);
                    if (choixFichier.current) choixFichier.current.value = "";
                  }}
                >
                  Retirer
                </Bouton>
              )}
            </div>
            <p className="vt-champ-aide">
              PDF ou image, 8 Mo au maximum. Un fichier joint ne porte pas de QR de vérification : seuls les documents générés ici
              sont certifiés.
            </p>
          </div>
        )}

        <p className="vt-meta">
          Le document est déposé dans un espace privé : seuls {nomPatient} et vous pourrez l’ouvrir, par un lien temporaire.
        </p>
      </fieldset>
      {nouveauType && (
        <Confirmation
          titre="Remplacer le texte ?" action="Remplacer le texte" onFermer={() => setNouveauType(null)}
          onConfirmer={() => appliquerType(nouveauType)}
        >
          Ce type part d’un modèle : le texte que vous avez écrit sera remplacé.
        </Confirmation>
      )}
    </Fenetre>
  );
}
