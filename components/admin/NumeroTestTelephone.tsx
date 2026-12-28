"use client";

import { useEffect, useState } from "react";
import { Attente, Bouton, Carte, EtatErreur, Message, Statut } from "@/components/vitalis/base";
import { Champ, Interrupteur } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Eye, EyeOff, Save, Trash2 } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { formatDateIntl } from "@/lib/dates";
import { chiffresTelephone, formaterTelephoneGN } from "@/lib/telephone";

/*
 * Carte « Numéro de test » de /espace-admin/messagerie.
 *
 * Tant qu'aucun agrégateur n'est branché, c'est le seul moyen d'exercer
 * l'inscription et le PIN oublié par téléphone. Activé, le numéro reçoit
 * toujours le même code sans qu'aucun message ne parte, et les écrans de
 * connexion l'AFFICHENT à tous : à désactiver dès l'ouverture au public.
 *
 * Enregistrement indépendant du reste de l'écran.
 */

interface Etat {
  test: { actif: boolean; numero: string; code: string } | null;
  compte: { nom: string; creeLe: string } | null;
}

export default function NumeroTestTelephone() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [illisible, setIllisible] = useState(false);
  const [actif, setActif] = useState(false);
  const [numero, setNumero] = useState("");
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [fermeture, setFermeture] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vivant = true;
    fetch("/api/admin/telephone-test")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((e: Etat) => {
        if (!vivant) return;
        setEtat(e);
        setIllisible(false);
        if (e.test) {
          setActif(e.test.actif);
          setNumero(chiffresTelephone(e.test.numero));
          setCode(e.test.code);
        }
      })
      .catch(() => vivant && setIllisible(true));
    return () => {
      vivant = false;
    };
  }, [version]);

  async function appeler(options: RequestInit): Promise<string | undefined> {
    const r = await fetch("/api/admin/telephone-test", options).catch(() => null);
    if (r?.ok) return;
    const corps = await r?.json().catch(() => null);
    return corps?.erreur ?? "Le réglage n’a pas pu être enregistré. Réessayez.";
  }

  async function enregistrer(prochainActif = actif) {
    setEnCours(true);
    setErreur(null);
    const echec = await appeler({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actif: prochainActif, numero, code }),
    });
    setEnCours(false);
    if (echec) return setErreur(echec);
    setActif(prochainActif);
    notifier(prochainActif ? "Numéro de test activé." : "Numéro de test désactivé.");
    setVersion((v) => v + 1);
  }

  return (
    <Carte
      titre="Numéro de test" corps={!illisible || Boolean(etat)}
      description="Sans agrégateur, aucun code de connexion par téléphone ne peut partir. Activé, ce numéro reçoit toujours le code ci-dessous, sans aucun envoi. Les autres numéros ne sont pas concernés."
      action={etat && (actif
        ? <Statut ton="attente" icone={Eye}>Visible de tous</Statut>
        : <Statut ton="neutre" icone={EyeOff}>Désactivé</Statut>)}
    >
      {illisible && !etat ? (
        <EtatErreur titre="Le numéro de test n’a pas pu être lu" reessayer={() => setVersion((v) => v + 1)} />
      ) : !etat ? (
        <Attente hauteur={120} />
      ) : (
        <div className="vt-pile">
          <div className="vt-reglage">
            <div>
              <p className="vt-fort">Activer le numéro et le code de test</p>
              <p className="vt-meta">Les pages Connexion et Inscription affichent alors le numéro et le code à tous les visiteurs.</p>
            </div>
            <Interrupteur libelle="Activer le numéro et le code de test" actif={actif} disabled={enCours} onChange={enregistrer} />
          </div>
          <form className="vt-pile" onSubmit={(e) => { e.preventDefault(); enregistrer(); }}>
            <div className="vt-grille">
              <Champ
                libelle="Numéro de test" inputMode="numeric" autoComplete="off" prefixe="+224"
                value={formaterTelephoneGN(numero)} onChange={(e) => setNumero(chiffresTelephone(e.target.value))}
              />
              <Champ
                libelle="Code reçu" inputMode="numeric" autoComplete="off" maxLength={6} aide="6 chiffres"
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
            {erreur && <Message ton="danger" annonce>{erreur}</Message>}
            <div className="vt-rangee">
              <Bouton type="submit" icone={Save} enCours={enCours}>Enregistrer le numéro et le code</Bouton>
              {etat.compte && (
                <Bouton niveau="tertiaire" icone={Trash2} disabled={enCours} onClick={() => setFermeture(true)}>Fermer le compte de test</Bouton>
              )}
            </div>
          </form>
          <p className="vt-meta">
            {etat.compte
              ? `Compte ouvert avec ce numéro : ${etat.compte.nom}, depuis le ${formatDateIntl(etat.compte.creeLe, { day: "numeric", month: "long", year: "numeric" })}. Fermez-le pour rejouer l’inscription.`
              : "Aucun compte n’est encore ouvert avec ce numéro : l’inscription par téléphone le créera."}
          </p>
        </div>
      )}
      {fermeture && etat?.compte && (
        <Confirmation
          destructif titre={`Fermer le compte de test de ${etat.compte.nom} ?`} action="Fermer le compte" onFermer={() => setFermeture(false)}
          onConfirmer={async () => {
            const echec = await appeler({ method: "DELETE" });
            if (echec) return echec;
            notifier("Compte de test fermé.");
            setVersion((v) => v + 1);
          }}
        >
          Le numéro est libéré. Le compte pourra être recréé par l’inscription.
        </Confirmation>
      )}
    </Carte>
  );
}
