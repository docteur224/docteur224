"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Bouton, BoutonIcone, Statut } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Menu, type EntreeFlottante } from "@/components/vitalis/flottants";
import {
  ArrowDown, ArrowUp, Ellipsis, Eye, EyeOff, Image as IconeImage, Pencil, Star, Trash2, Upload, type Icone,
} from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";

/* Ce que partagent les Conseils santé et le Blog : listes, lignes et image. */

const ECHEC = "L’opération a échoué. Vérifiez votre connexion et vos droits, puis réessayez.";

/** Lecture d'une liste. `lire` doit être stable (fonction de module). */
export function useDonnees<T>(lire: () => Promise<T>, defaut: T) {
  const [etat, setEtat] = useState({ donnees: defaut, chargement: true, erreur: false });
  const recharger = useCallback(
    () => lire()
      .then((donnees) => setEtat({ donnees, chargement: false, erreur: false }))
      .catch(() => setEtat((e) => ({ ...e, chargement: false, erreur: true }))),
    [lire]
  );
  useEffect(() => {
    void recharger();
  }, [recharger]);
  return { ...etat, recharger };
}

export function Vignette({ url, emoji, icone: Pictogramme = IconeImage }: { url?: string | null; emoji?: string | null; icone?: Icone }) {
  return (
    <span className="vt-vignette" aria-hidden="true" data-emoji-libre>
      {/* eslint-disable-next-line @next/next/no-img-element -- déjà réduite par Cloudinary */}
      {url ? <img src={url} alt="" loading="lazy" /> : emoji || <Pictogramme taille={20} />}
    </span>
  );
}

type Action = () => Promise<boolean>;

/** Une fiche ou un article : ce qu'on publie, met en avant, ordonne et supprime. */
export function LignePublication({
  nom, detail, vignette, publie, vedette, onPublier, onVedette, onMonter, onDescendre, onModifier, suppression, recharger,
}: {
  nom: string;
  detail?: ReactNode;
  vignette: ReactNode;
  publie?: boolean;
  vedette?: boolean;
  onPublier?: Action;
  onVedette?: Action;
  /** `null` : première ou dernière de la liste. Absent : la liste n'a pas d'ordre. */
  onMonter?: Action | null;
  onDescendre?: Action | null;
  onModifier: () => void;
  suppression: { action: Action; titre: string; bouton: string; consequence: string };
  recharger: () => Promise<void>;
}) {
  const [occupe, setOccupe] = useState(false);
  const [aSupprimer, setASupprimer] = useState(false);

  async function agir(action: Action, fait?: string) {
    setOccupe(true);
    const ok = await action().catch(() => false);
    if (!ok) notifier(ECHEC, "erreur");
    else if (fait) notifier(fait);
    await recharger();
    setOccupe(false);
  }

  const entrees: EntreeFlottante[] = [];
  if (onVedette) {
    entrees.push({
      libelle: vedette ? "Retirer de la une" : "Mettre à la une", icone: Star, desactive: occupe,
      action: () => void agir(onVedette, vedette ? "Retiré de la une." : "Mis à la une."),
    });
  }
  if (onMonter !== undefined) entrees.push({ libelle: "Monter", icone: ArrowUp, desactive: occupe || !onMonter, action: () => onMonter && void agir(onMonter) });
  if (onDescendre !== undefined) entrees.push({ libelle: "Descendre", icone: ArrowDown, desactive: occupe || !onDescendre, action: () => onDescendre && void agir(onDescendre) });
  entrees.push({ libelle: "Supprimer", icone: Trash2, danger: true, desactive: occupe, action: () => setASupprimer(true) });

  return (
    <li className="vt-ligne vt-publication">
      {vignette}
      <div className="vt-ligne-texte">
        <p className="vt-fort vt-coupable">{nom}</p>
        {(publie !== undefined || vedette) && (
          <p className="vt-rangee">
            {publie !== undefined && (publie ? <Statut ton="succes">Publié</Statut> : <Statut ton="neutre" icone={EyeOff}>Brouillon</Statut>)}
            {vedette && <Statut ton="info" icone={Star}>À la une</Statut>}
          </p>
        )}
        {detail && <p className="vt-meta vt-deux-lignes">{detail}</p>}
      </div>
      <div className="vt-ligne-suite">
        {onPublier && (
          <Bouton
            petit icone={publie ? EyeOff : Eye} enCours={occupe} aria-label={`${publie ? "Dépublier" : "Publier"} « ${nom} »`}
            onClick={() => void agir(onPublier, publie ? "Dépublié : le public ne le voit plus." : "Publié : le public le voit.")}
          >
            {publie ? "Dépublier" : "Publier"}
          </Bouton>
        )}
        <Bouton petit icone={Pencil} aria-label={`Modifier « ${nom} »`} onClick={onModifier}>Modifier</Bouton>
        <Menu
          libelle={`Autres actions : ${nom}`} entrees={entrees}
          declencheur={(props) => <BoutonIcone petit libelle={`Autres actions : ${nom}`} icone={Ellipsis} {...props} />}
        />
      </div>
      {aSupprimer && (
        <Confirmation
          destructif icone={Trash2} titre={suppression.titre} action={suppression.bouton} onFermer={() => setASupprimer(false)}
          onConfirmer={async () => {
            if (!(await suppression.action())) return ECHEC;
            notifier("Suppression faite.");
            void recharger();
          }}
        >
          {suppression.consequence}
        </Confirmation>
      )}
    </li>
  );
}

interface ImagePosee {
  url: string | null;
  id: string | null;
}

/**
 * Image d'une fiche en cours de rédaction. Celle qui était enregistrée à
 * l'ouverture n'est détruite qu'APRÈS un enregistrement réussi ; toute autre
 * est provisoire, et se détruit si on la remplace, la retire ou abandonne.
 */
export function useImageProvisoire({ route, courante, televerser, onChange, onErreur }: {
  route: string;
  courante: ImagePosee;
  televerser: (fichier: File) => Promise<{ url: string; public_id: string } | { erreur: string }>;
  onChange: (image: ImagePosee) => void;
  onErreur: (message: string | null) => void;
}) {
  const initiale = useRef(courante.id);
  const [envoi, setEnvoi] = useState(false);
  const detruire = (id: string) => {
    fetch(`${route}?public_id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
  };
  /** Retire du stockage l'image posée pendant cette session, s'il y en a une. */
  const abandonner = () => {
    if (courante.id && courante.id !== initiale.current) detruire(courante.id);
  };
  return {
    envoi,
    abandonner,
    /** Après un enregistrement réussi : l'image remplacée n'a plus d'usage. */
    solder: () => {
      if (initiale.current && initiale.current !== courante.id) detruire(initiale.current);
    },
    retirer: () => {
      abandonner();
      onChange({ url: null, id: null });
    },
    choisir: async (fichier: File) => {
      onErreur(null);
      setEnvoi(true);
      abandonner();
      const res = await televerser(fichier);
      setEnvoi(false);
      if ("erreur" in res) return onErreur(res.erreur);
      onChange({ url: res.url, id: res.public_id });
    },
  };
}

export function ChampImage({ libelle, url, image, large }: {
  libelle: string;
  url: string | null;
  image: ReturnType<typeof useImageProvisoire>;
  /** Couverture en 16/9 plutôt qu'en carré. */
  large?: boolean;
}) {
  const fichier = useRef<HTMLInputElement>(null);
  return (
    <div role="group" aria-label={libelle}>
      <p className="vt-legende">{libelle}</p>
      <div className="vt-champ-image">
        <span className={`vt-vignette vt-vignette-${large ? "large" : "grande"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- déjà réduite par Cloudinary */}
          {url ? <img src={url} alt="Aperçu" /> : <IconeImage />}
        </span>
        <div>
          <input
            ref={fichier} type="file" accept="image/jpeg,image/png,image/webp" hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void image.choisir(f);
            }}
          />
          <div className="vt-rangee">
            <Bouton icone={Upload} enCours={image.envoi} onClick={() => fichier.current?.click()}>
              {url ? "Changer l’image" : "Ajouter une image"}
            </Bouton>
            {url && !image.envoi && <Bouton niveau="tertiaire" icone={Trash2} onClick={image.retirer}>Retirer</Bouton>}
          </div>
          <p className="vt-champ-aide vt-bloc">JPEG, PNG ou WebP, 5 Mo maximum.</p>
        </div>
      </div>
    </div>
  );
}
