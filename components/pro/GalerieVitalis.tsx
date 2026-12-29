"use client";

import { useRef, useState } from "react";
import { Attente, Bouton, BoutonIcone, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Image as IconeImage, Plus, Trash2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  ajouterPhoto, EXTENSIONS_PHOTO, MAX_PHOTOS, supprimerPhoto, TAILLE_MAX_PHOTO, TYPES_PHOTO, useGaleriePhotos,
  type PhotoPro,
} from "@/lib/photos-pro";

/*
 * Galerie d'un médecin ou d'un établissement (identité VITALIS). Type, poids et
 * nombre sont revérifiés par le serveur et par la base.
 */
export default function GalerieVitalis({ proprietaireId, type }: {
  proprietaireId: string | undefined;
  type: "medecin" | "etablissement";
}) {
  const { photos, chargement, erreur: illisible, recharger } = useGaleriePhotos(proprietaireId, type);
  const champ = useRef<HTMLInputElement>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [aAjouter, setAAjouter] = useState<{ fichier: File; apercu: string } | null>(null);
  const [aRetirer, setARetirer] = useState<PhotoPro | null>(null);
  const complete = photos.length >= MAX_PHOTOS;

  function choisir(fichier: File) {
    setErreur(null);
    if (!TYPES_PHOTO.includes(fichier.type)) return setErreur(`Format non accepté. Utilisez un ${EXTENSIONS_PHOTO}.`);
    if (fichier.size > TAILLE_MAX_PHOTO) return setErreur("Image trop lourde (1 Mo maximum).");
    setAAjouter({ fichier, apercu: URL.createObjectURL(fichier) });
  }

  function refermer() {
    if (aAjouter) URL.revokeObjectURL(aAjouter.apercu);
    setAAjouter(null);
  }

  if (illisible) return <EtatErreur titre="Les photos n’ont pas pu être chargées" reessayer={recharger} />;

  return (
    <div className="vt-pile">
      {chargement || !proprietaireId ? <Attente hauteur={104} /> : photos.length === 0 ? (
        <EtatVide icone={IconeImage} titre="Aucune photo pour l’instant">
          Elles s’affichent sur votre fiche publique.
        </EtatVide>
      ) : (
        <ul className="vt-galerie">
          {photos.map((p) => (
            <li key={p.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- déjà réduite par Cloudinary */}
              <img src={p.url} alt={p.legende || "Photo sans légende"} loading="lazy" />
              <div>
                <span className="vt-une-ligne vt-meta">{p.legende || "Sans légende"}</span>
                <BoutonIcone
                  petit icone={Trash2} libelle={p.legende ? `Retirer la photo « ${p.legende} »` : "Retirer la photo"}
                  onClick={() => setARetirer(p)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      <div className="vt-rangee">
        <Bouton icone={Plus} disabled={complete || chargement || !proprietaireId} onClick={() => champ.current?.click()}>Ajouter une photo</Bouton>
        <span className="vt-meta">
          {chargement ? "" : `${photos.length} sur ${MAX_PHOTOS}. `}
          {complete ? "Retirez une photo pour en ajouter une autre." : `${EXTENSIONS_PHOTO}, 1 Mo maximum par photo.`}
        </span>
      </div>
      <input
        ref={champ} type="file" accept={TYPES_PHOTO.join(",")} hidden
        onChange={(e) => {
          const fichier = e.target.files?.[0];
          e.target.value = "";
          if (fichier) choisir(fichier);
        }}
      />

      {aAjouter && (
        <FenetreAjout
          {...aAjouter} onFermer={refermer}
          onFait={() => {
            refermer();
            notifier("Photo ajoutée.");
            recharger();
          }}
        />
      )}
      {aRetirer && (
        <Confirmation
          destructif titre={aRetirer.legende ? `Retirer la photo « ${aRetirer.legende} » ?` : "Retirer cette photo ?"}
          action="Retirer la photo" onFermer={() => setARetirer(null)}
          onConfirmer={async () => {
            const res = await supprimerPhoto(aRetirer.id);
            if (res.erreur) return res.erreur;
            notifier("Photo retirée.");
            recharger();
          }}
        >
          Elle disparaît de votre fiche publique.
        </Confirmation>
      )}
    </div>
  );
}

function FenetreAjout({ fichier, apercu, onFermer, onFait }: {
  fichier: File;
  apercu: string;
  onFermer: () => void;
  onFait: () => void;
}) {
  const [legende, setLegende] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer() {
    if (enCours) return;
    setErreur(null);
    setEnCours(true);
    const res = await ajouterPhoto(fichier, legende.trim());
    setEnCours(false);
    if (res.erreur) setErreur(res.erreur);
    else onFait();
  }

  return (
    <Fenetre
      titre="Ajouter une photo" onFermer={onFermer} bloquee={enCours} onEnvoyer={() => void envoyer()}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>Ajouter la photo</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local, avant envoi */}
        <img className="vt-apercu-photo" src={apercu} alt="Aperçu de la photo choisie" />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ
          libelle="Légende (facultatif)" placeholder="Ex. Salle d’attente" aide="Affichée avec la photo, 120 caractères au plus."
          maxLength={120} value={legende} onChange={(e) => setLegende(e.target.value)}
        />
      </div>
    </Fenetre>
  );
}
