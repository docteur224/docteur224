"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Attente, Bouton, Message } from "@/components/vitalis/base";
import { MotDePasse } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { lireEtatPin, modifierPin } from "@/lib/auth-telephone";
import { LONGUEUR_PIN, masquerTelephone, MESSAGE_PIN, pinValide } from "@/lib/pin";

/**
 * Le code PIN d'un compte ouvert par téléphone, à la place du mot de passe que
 * son titulaire n'a jamais eu. `repli` (le mot de passe) sert à tous les autres
 * comptes ; une lecture en échec ne montre ni l'un ni l'autre.
 */
export default function ReglagePin({ repli }: { repli: ReactNode }) {
  const [etat, setEtat] = useState<Awaited<ReturnType<typeof lireEtatPin>> | null>(null);
  const [version, setVersion] = useState(0);
  const [ouverte, setOuverte] = useState(false);

  useEffect(() => {
    let actif = true;
    void lireEtatPin().then((e) => {
      if (actif) setEtat(e);
    });
    return () => {
      actif = false;
    };
  }, [version]);

  if (!etat) return <div className="vt-reglage"><Attente hauteur={44} /></div>;
  if (etat.erreur) {
    return (
      <Message ton="attente" action={<Bouton onClick={() => setVersion((v) => v + 1)}>Réessayer</Bouton>}>
        Votre moyen de connexion n’a pas pu être vérifié.
      </Message>
    );
  }
  if (!etat.telephone) return <>{repli}</>;
  return (
    <div className="vt-reglage">
      <div>
        <p className="vt-fort">Code PIN</p>
        <p className="vt-meta">Connexion avec le {masquerTelephone(etat.telephone)} et votre code à {LONGUEUR_PIN} chiffres.</p>
      </div>
      <Bouton aria-label="Modifier le code PIN" onClick={() => setOuverte(true)}>Modifier</Bouton>
      {ouverte && <FenetrePin onFermer={() => setOuverte(false)} />}
    </div>
  );
}

function FenetrePin({ onFermer }: { onFermer: () => void }) {
  const verrou = useVerrou();
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const plein = (v: string) => v.length === LONGUEUR_PIN;
  const valide = plein(actuel) && pinValide(nouveau) && nouveau === confirmation;

  async function envoyer() {
    if (!valide) return;
    setEnCours(true);
    setErreur("");
    const res = await modifierPin(actuel, nouveau);
    setEnCours(false);
    if (res.erreur) {
      setActuel("");
      return setErreur(res.erreur);
    }
    notifier("Code PIN modifié.");
    onFermer();
  }

  const champ = (libelle: string, valeur: string, poser: (v: string) => void, reste: { aide?: string; erreur?: string | null }) => (
    <MotDePasse
      libelle={libelle} inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={LONGUEUR_PIN} value={valeur}
      onChange={(e) => poser(e.target.value.replace(/\D/g, "").slice(0, LONGUEUR_PIN))} {...reste}
    />
  );

  return (
    <Fenetre
      titre="Modifier le code PIN" onFermer={onFermer} bloquee={enCours} modifiee={!!(actuel || nouveau || confirmation)}
      onEnvoyer={() => verrou(envoyer)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours} disabled={!valide}>Enregistrer</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        {champ("Code PIN actuel", actuel, setActuel, {})}
        {champ("Nouveau code PIN", nouveau, setNouveau, plein(nouveau) && !pinValide(nouveau)
          ? { erreur: MESSAGE_PIN } : { aide: "4 chiffres difficiles à deviner, pas de 0000 ni de 1234." })}
        {champ("Confirmer le nouveau code PIN", confirmation, setConfirmation, {
          erreur: plein(confirmation) && confirmation !== nouveau ? "Les deux codes PIN ne correspondent pas." : null,
        })}
      </div>
    </Fenetre>
  );
}
