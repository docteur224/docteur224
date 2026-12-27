"use client";

import { useState, type ReactNode } from "react";
import { Attente, Bouton, BoutonIcone, Carte, EtatErreur, Message } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Plus, X } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { ajouterAListeContenu, useListeContenu, type CleListeContenu, type EtatLecture } from "@/lib/admin";

/* Listes de référence des Paramètres : villes, assurances, communes, spécialités. */

/** Entrée d'une liste, avec sa croix quand elle peut être retirée. */
export function Jeton({ nom, onRetirer, children }: { nom: string; onRetirer?: () => void; children?: ReactNode }) {
  return (
    <li className="vt-jeton">
      {children ?? <span>{nom}</span>}
      {onRetirer && <BoutonIcone petit libelle={`Retirer ${nom}`} icone={X} onClick={onRetirer} />}
    </li>
  );
}

/** Attente, échec et liste vide, communs à toutes les listes. */
export function Jetons({ lecture, vide, enAttente, children }: {
  lecture: EtatLecture;
  vide: string | false;
  enAttente?: boolean;
  children: ReactNode;
}) {
  if (lecture.erreur && vide) return <EtatErreur titre="La liste n’a pas pu être lue" reessayer={lecture.recharger} />;
  if (lecture.chargement || enAttente) return <Attente hauteur={40} />;
  if (vide) return <p className="vt-meta">{vide}</p>;
  return (
    <>
      {lecture.erreur && <Message ton="attente">La liste n’a pas pu être actualisée. Elle montre la dernière lecture réussie.</Message>}
      <ul className="vt-jetons">{children}</ul>
    </>
  );
}

/** Villes et assurances : on y ajoute, l'ordre est alphabétique. */
export function CarteListe({ cle, titre, objet }: { cle: CleListeContenu; titre: string; objet: string }) {
  const { liste, ...lecture } = useListeContenu(cle);
  const [ajout, setAjout] = useState(false);
  return (
    <Carte titre={titre} action={<Bouton icone={Plus} onClick={() => setAjout(true)}>Ajouter une {objet}</Bouton>}>
      <Jetons lecture={lecture} vide={liste.length === 0 && `Aucune ${objet} référencée.`}>
        {liste.map((nom) => <Jeton key={nom} nom={nom} />)}
      </Jetons>
      {ajout && (
        <FenetreAjout
          objet={objet} onFermer={() => setAjout(false)}
          onAjouter={async (valeur) => {
            const { erreur } = await ajouterAListeContenu(cle, valeur);
            if (!erreur) lecture.recharger();
            return erreur;
          }}
        />
      )}
    </Carte>
  );
}

function FenetreAjout({ objet, onAjouter, onFermer }: {
  objet: string;
  onAjouter: (valeur: string) => Promise<string | undefined>;
  onFermer: () => void;
}) {
  const [valeur, setValeur] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function envoyer() {
    const nom = valeur.trim();
    if (!nom) return setErreur(`Saisissez le nom de la ${objet}.`);
    setEnCours(true);
    const echec = await onAjouter(nom);
    setEnCours(false);
    if (echec) return setErreur(echec);
    notifier(`${nom} est ajoutée.`);
    onFermer();
  }

  return (
    <Fenetre
      titre={`Ajouter une ${objet}`} onFermer={onFermer} onEnvoyer={() => void envoyer()} bloquee={enCours}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" icone={Plus} enCours={enCours}>Ajouter</Bouton>
        </>
      }
    >
      <Champ
        libelle={`Nom de la ${objet}`} value={valeur} erreur={erreur} autoComplete="off"
        onChange={(e) => {
          setValeur(e.target.value);
          setErreur(null);
        }}
      />
    </Fenetre>
  );
}

