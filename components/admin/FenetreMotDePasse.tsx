"use client";

import { useState, type ReactNode } from "react";
import { Bouton, Message } from "@/components/vitalis/base";
import { MotDePasse } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";

/*
 * Changement d'un mot de passe. L'ancien est toujours exigé : sans lui, une
 * session laissée ouverte suffirait à s'emparer du compte.
 */
export default function FenetreMotDePasse({ sousTitre, info, aide, changer, onFermer, onFait }: {
  sousTitre?: string;
  info?: ReactNode;
  /** Sous la confirmation. */
  aide?: string;
  changer: (actuel: string, nouveau: string) => Promise<{ erreur?: string }>;
  onFermer: () => void;
  onFait: () => void;
}) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const court = nouveau.length < 8;
  const differe = nouveau !== confirmation;
  const valide = actuel !== "" && !court && !differe;

  async function soumettre() {
    if (!valide || enCours) return;
    setErreur(null);
    setEnCours(true);
    const res = await changer(actuel, nouveau);
    setEnCours(false);
    if (res.erreur) setErreur(res.erreur);
    else onFait();
  }

  return (
    <Fenetre
      titre="Modifier le mot de passe" sousTitre={sousTitre} onFermer={onFermer} bloquee={enCours}
      modifiee={!!(actuel || nouveau || confirmation)} onEnvoyer={() => void soumettre()}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours} disabled={!valide}>Enregistrer</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {info && <Message>{info}</Message>}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <MotDePasse libelle="Mot de passe actuel" autoComplete="current-password" value={actuel} onChange={(e) => setActuel(e.target.value)} />
        <MotDePasse
          libelle="Nouveau mot de passe" value={nouveau}
          aide={nouveau && court ? undefined : "Huit caractères au minimum."}
          erreur={nouveau && court ? "Huit caractères au minimum." : undefined} onChange={(e) => setNouveau(e.target.value)}
        />
        <MotDePasse
          libelle="Confirmer le nouveau mot de passe" aide={aide} value={confirmation}
          erreur={confirmation && differe ? "Les deux mots de passe ne correspondent pas." : undefined}
          onChange={(e) => setConfirmation(e.target.value)}
        />
      </div>
    </Fenetre>
  );
}
