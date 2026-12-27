"use client";

import { useRef, useState } from "react";
import BarreEnregistrer from "@/components/admin/BarreEnregistrer";
import { Bouton, Carte, Message } from "@/components/vitalis/base";
import { Champ, Choix } from "@/components/vitalis/champs";
import { MessageCircle, RotateCcw, Upload } from "@/components/vitalis/icones";
import { CHARTE_DEFAUT } from "@/lib/charte-couleurs";
import { appeler, useFormulaire, type LectureReglages } from "./communs";

export default function Apparence({ reglages, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const f = useFormulaire(() => ({
    titre: "", sousTitre: "", couleur: "", logo: "", position: "droite",
    ...reglages.apparence,
  }), (apparence) => ({ apparence }), onEnregistre);
  const a = f.valeurs;
  const [envoi, setEnvoi] = useState(false);
  const [erreurLogo, setErreurLogo] = useState<string | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const couleur = a.couleur || CHARTE_DEFAUT.principale;

  const televerser = async (image: File) => {
    setEnvoi(true);
    setErreurLogo(null);
    const donnees = new FormData();
    donnees.set("image", image);
    const r = await appeler<{ url: string }>("logo", "POST", donnees);
    setEnvoi(false);
    if (r.erreur) return setErreurLogo(r.erreur);
    f.changer({ logo: r.donnees!.url });
  };

  return (
    <div className="vt-pile">
      <div className="vt-colonnes">
        <div className="vt-pile">
          <Carte titre="Textes">
            <div className="vt-grille vt-grille-large">
              <Champ libelle="Titre" value={a.titre} maxLength={40} placeholder="Docteur 224" onChange={(e) => f.changer({ titre: e.target.value })} />
              <Champ libelle="Sous-titre" value={a.sousTitre} maxLength={80} placeholder="Comment pouvons-nous vous aider ?" onChange={(e) => f.changer({ sousTitre: e.target.value })} />
            </div>
          </Carte>
          <Carte titre="Couleur et logo">
            <div className="vt-pile">
              <div className="vt-rangee">
                <input
                  type="color" className="vt-couleur" aria-label="Couleur principale" value={couleur}
                  onChange={(e) => f.changer({ couleur: e.target.value })}
                />
                <span>{a.couleur || "Couleur du site (suit les campagnes)"}</span>
                {a.couleur && <Bouton niveau="tertiaire" icone={RotateCcw} onClick={() => f.changer({ couleur: "" })}>Couleur du site</Bouton>}
              </div>
              <div className="vt-rangee">
                <Bouton icone={Upload} enCours={envoi} onClick={() => fichier.current?.click()}>
                  {a.logo ? "Changer le logo" : "Téléverser un logo"}
                </Bouton>
                {a.logo && <Bouton niveau="tertiaire" icone={RotateCcw} onClick={() => f.changer({ logo: "" })}>Logo du site</Bouton>}
                <input
                  ref={fichier} type="file" hidden accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const choisi = e.target.files?.[0];
                    e.target.value = "";
                    if (choisi) void televerser(choisi);
                  }}
                />
              </div>
              {erreurLogo && <Message ton="danger" annonce>{erreurLogo}</Message>}
            </div>
          </Carte>
          <Carte titre="Position de la bulle">
            <div role="radiogroup" aria-label="Position de la bulle" className="vt-rangee vt-rangee-aeree">
              {(["droite", "gauche"] as const).map((p) => (
                <Choix key={p} type="radio" name="position" checked={a.position === p} onChange={() => f.changer({ position: p })}>
                  En bas à {p}
                </Choix>
              ))}
            </div>
          </Carte>
        </div>

        <aside>
          <Carte titre="Aperçu">
            <div aria-hidden="true" className="vt-apercu-bulle">
              <div>
                <p className="vt-rangee">
                  <b style={{ background: couleur }}>Messages</b>
                  <span>Articles</span>
                </p>
                <p className="vt-identite">
                  {/* eslint-disable-next-line @next/next/no-img-element -- aperçu d'une adresse réglable */}
                  <img src={a.logo || "/Favicon_Docteur224_Transparent.png"} alt="" />
                  <span>
                    <b>{a.titre || "Docteur 224"}</b>
                    <span className="vt-meta vt-bloc">{a.sousTitre || "Comment pouvons-nous vous aider ?"}</span>
                  </span>
                </p>
              </div>
              <i data-cote={a.position} style={{ background: couleur }}><MessageCircle taille={20} /></i>
            </div>
          </Carte>
        </aside>
      </div>
      <BarreEnregistrer formulaire={f} />
    </div>
  );
}
