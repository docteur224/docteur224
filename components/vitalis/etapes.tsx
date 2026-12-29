"use client";

import { useState, type ReactNode } from "react";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Check } from "@/components/vitalis/icones";
import { chiffresTelephone, formaterTelephoneGN, telephoneGuineenValide } from "@/lib/telephone";

/*
 * Formulaire en étapes numérotées et fiche patient minimale : la prise de
 * rendez-vous de la console et celle de l'espace assistant(e).
 */

/** Après le rendu : le bouton cliqué a souvent disparu avec son étape. */
export const allerA = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

/* ===== Étapes ===== */

export function Etape({ numero, titre, faite, children }: { numero: number; titre: string; faite: boolean; children: ReactNode }) {
  return (
    <section className="vt-carte" aria-labelledby={`etape-${numero}`}>
      <div className="vt-etape-tete">
        <span className={`vt-etape-numero${faite ? " vt-faite" : ""}`} aria-hidden="true">
          {faite ? <Check taille={16} trait={2} /> : numero}
        </span>
        <h2 id={`etape-${numero}`} tabIndex={-1}>
          <span className="vt-cache">Étape {numero}{faite ? ", remplie" : ""} : </span>{titre}
        </h2>
      </div>
      <div className="vt-lignes">{children}</div>
    </section>
  );
}

export function Recap({ libelle, valeur, detail }: { libelle: string; valeur: string | null; detail?: string | null }) {
  return (
    <div>
      <dt>{libelle}</dt>
      <dd>
        {valeur ? <b className="vt-fort">{valeur}</b> : "—"}
        {valeur && detail && <span className="vt-meta vt-bloc">{detail}</span>}
      </dd>
    </div>
  );
}

/* ===== Nouvelle fiche ===== */

export interface NouvelleFiche {
  nom: string;
  prenom: string;
  telephone: string;
}

/** La fiche n'est créée en base qu'avec le rendez-vous, en une seule écriture. */
export function CreationFiche({ depart, aideTelephone, onValider, onFermer }: {
  depart: NouvelleFiche;
  aideTelephone?: string;
  onValider: (fiche: NouvelleFiche) => void;
  onFermer: () => void;
}) {
  const [fiche, setFiche] = useState(depart);
  const [tente, setTente] = useState(false);
  const poser = (champ: keyof NouvelleFiche) => (valeur: string) => setFiche({ ...fiche, [champ]: valeur });
  const erreurNom = (v: string) => (v.trim() ? null : "Indiquez le nom. Exemple : Camara.");
  const erreurPrenom = (v: string) => (v.trim() ? null : "Indiquez le prénom. Exemple : Mariama.");
  const erreurTelephone = (v: string) =>
    telephoneGuineenValide(chiffresTelephone(v))
      ? null
      : "Le numéro doit comporter 9 chiffres et commencer par 6. Exemple : 622 00 00 00.";
  const valide = !erreurNom(fiche.nom) && !erreurPrenom(fiche.prenom) && !erreurTelephone(fiche.telephone);

  return (
    <Fenetre
      titre="Créer une fiche patient" onFermer={onFermer}
      modifiee={fiche.nom !== depart.nom || fiche.prenom !== depart.prenom || fiche.telephone !== depart.telephone}
      onEnvoyer={() => {
        if (valide) onValider({ nom: fiche.nom.trim(), prenom: fiche.prenom.trim(), telephone: fiche.telephone });
        else setTente(true);
      }}
      pied={
        <>
          <BoutonFermer />
          <Bouton niveau="principal" type="submit">Utiliser cette fiche</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Message>
          Le patient n’a pas besoin de compte : une fiche minimale suffit, il pourra la réclamer plus tard.
        </Message>
        <Champ
          libelle="Nom" required autoComplete="off" value={fiche.nom} valider={erreurNom}
          erreur={tente ? erreurNom(fiche.nom) : null} onChange={(e) => poser("nom")(e.target.value)}
        />
        <Champ
          libelle="Prénom" required autoComplete="off" value={fiche.prenom} valider={erreurPrenom}
          erreur={tente ? erreurPrenom(fiche.prenom) : null} onChange={(e) => poser("prenom")(e.target.value)}
        />
        <Champ
          libelle="Téléphone" required prefixe="+224" inputMode="numeric" autoComplete="off" placeholder="6XX XX XX XX"
          aide={aideTelephone}
          value={formaterTelephoneGN(fiche.telephone)} valider={erreurTelephone}
          erreur={tente ? erreurTelephone(fiche.telephone) : null}
          onChange={(e) => poser("telephone")(chiffresTelephone(e.target.value))}
        />
      </div>
    </Fenetre>
  );
}
