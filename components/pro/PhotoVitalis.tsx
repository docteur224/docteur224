"use client";

import { useRef, useState } from "react";
import { Avatar, Bouton, Message } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Trash2, Upload } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";

/*
 * Photo d'un médecin ou d'un établissement (identité VITALIS). Même route que
 * PhotoProfil : /api/photo-medecin. Type et poids sont revérifiés par le
 * serveur ; ici ils ne servent qu'à répondre sans aller-retour.
 */

const TAILLE_MAX = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

async function appeler(methode: "POST" | "DELETE", echec: string, corps?: FormData): Promise<string | undefined> {
  try {
    const reponse = await fetch("/api/photo-medecin", { method: methode, body: corps });
    const donnees = await reponse.json();
    return reponse.ok ? undefined : (donnees.erreur ?? echec);
  } catch {
    return "Connexion perdue. Réessayez.";
  }
}

export default function PhotoVitalis({ photoUrl, nom, onChangement }: {
  photoUrl: string | null;
  /** Donne les initiales tant qu'aucune photo n'est enregistrée. */
  nom: string;
  /** Après un envoi ou un retrait réussi : relire la fiche. */
  onChangement: () => void;
}) {
  const champ = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [aRetirer, setARetirer] = useState(false);

  async function envoyer(fichier: File) {
    setErreur(null);
    if (!TYPES.includes(fichier.type)) return setErreur("Utilisez un JPEG, un PNG ou un WebP.");
    if (fichier.size > TAILLE_MAX) return setErreur("Image trop lourde (5 Mo maximum).");
    setEnvoi(true);
    const corps = new FormData();
    corps.append("photo", fichier);
    const echec = await appeler("POST", "L’envoi a échoué.", corps);
    setEnvoi(false);
    if (echec) return setErreur(echec);
    notifier("Photo enregistrée.");
    onChangement();
  }

  return (
    <div className="vt-pile vt-pile-serree">
      <div className="vt-champ-image">
        <span className="vt-portrait"><Avatar nom={nom} photo={photoUrl} /></span>
        <div>
          <input
            ref={champ} type="file" accept={TYPES.join(",")} hidden
            onChange={(e) => {
              const fichier = e.target.files?.[0];
              e.target.value = "";
              if (fichier) void envoyer(fichier);
            }}
          />
          <div className="vt-rangee">
            <Bouton icone={Upload} enCours={envoi} onClick={() => champ.current?.click()}>
              {photoUrl ? "Changer la photo" : "Ajouter une photo"}
            </Bouton>
            {photoUrl && !envoi && <Bouton niveau="tertiaire" icone={Trash2} onClick={() => setARetirer(true)}>Retirer</Bouton>}
          </div>
          <p className="vt-champ-aide vt-bloc">JPEG, PNG ou WebP, 5 Mo maximum.</p>
        </div>
      </div>
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      {aRetirer && (
        <Confirmation
          destructif titre="Retirer la photo ?" action="Retirer la photo"
          onConfirmer={async () => {
            const echec = await appeler("DELETE", "Le retrait a échoué.");
            if (echec) return echec;
            notifier("Photo retirée.");
            onChangement();
          }}
          onFermer={() => setARetirer(false)}
        >
          Les initiales la remplaceront partout où elle s’affiche.
        </Confirmation>
      )}
    </div>
  );
}
