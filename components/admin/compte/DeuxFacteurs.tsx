"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { Attente, Bouton, Message, Statut } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import {
  commencerEnrolementTotp, confirmerEnrolementTotp, listerFacteursTotp, retirerFacteurTotp, type EnrolementTotp,
  type FacteurTotp,
} from "@/lib/mfa";

/*
 * Double authentification (TOTP) : activer ou retirer un deuxième facteur. Le
 * secret reste chez Supabase ; il n'est montré que le temps de l'enrôlement.
 */

/** Le QR encode l'URI otpauth:// ; correction « M », comme les documents. */
function qrDepuisUri(uri: string): string {
  const qr = qrcode(0, "M");
  qr.addData(uri);
  qr.make();
  return qr.createDataURL(5, 2);
}

export default function DeuxFacteurs() {
  const [facteurs, setFacteurs] = useState<FacteurTotp[] | null>(null);
  const [illisible, setIllisible] = useState(false);
  const [enrolement, setEnrolement] = useState<EnrolementTotp | null>(null);
  const [retrait, setRetrait] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const actif = !!facteurs?.length;

  const recharger = useCallback(
    () => listerFacteursTotp()
      .then((liste) => { setFacteurs(liste); setIllisible(false); })
      .catch(() => setIllisible(true)),
    []
  );
  useEffect(() => {
    void recharger();
  }, [recharger]);

  async function activer() {
    setErreur(null);
    setEnCours(true);
    const { enrolement: e, erreur: err } = await commencerEnrolementTotp();
    setEnCours(false);
    if (err || !e) setErreur(err ?? "Impossible d’ouvrir l’enrôlement.");
    else setEnrolement(e);
  }

  return (
    <div className="vt-reglage">
      <div>
        <p className="vt-fort">Authentification à deux facteurs (2FA)</p>
        <p className="vt-meta">
          {actif
            ? "Un code d’application est demandé à la connexion."
            : "Un code à usage unique, depuis une application d’authentification (Google Authenticator, Authy…)."}
        </p>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
      {illisible ? (
        <div className="vt-rangee"><span className="vt-meta">État inconnu</span><Bouton onClick={() => void recharger()}>Réessayer</Bouton></div>
      ) : facteurs === null ? (
        <Attente largeur={88} hauteur={32} />
      ) : actif ? (
        <div className="vt-rangee">
          <Statut ton="succes">Activée</Statut>
          <Bouton onClick={() => setRetrait(true)}>Désactiver</Bouton>
        </div>
      ) : (
        <Bouton enCours={enCours} onClick={() => void activer()}>Activer</Bouton>
      )}

      {enrolement && (
        <FenetreEnrolement
          enrolement={enrolement} onFermer={() => setEnrolement(null)}
          onFait={() => {
            setEnrolement(null);
            notifier("Double authentification activée.");
            void recharger();
          }}
        />
      )}
      {retrait && facteurs && (
        <Confirmation
          destructif titre="Retirer la double authentification ?" action="Retirer la 2FA" annuler="Garder"
          onFermer={() => setRetrait(false)}
          onConfirmer={async () => {
            const { erreur: err } = await retirerFacteurTotp(facteurs[0].id);
            if (err) return err;
            notifier("Double authentification retirée.");
            void recharger();
          }}
        >
          Votre compte ne sera plus protégé que par le mot de passe.
        </Confirmation>
      )}
    </div>
  );
}

function FenetreEnrolement({ enrolement, onFermer, onFait }: {
  enrolement: EnrolementTotp;
  onFermer: () => void;
  onFait: () => void;
}) {
  const [code, setCode] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const qr = useMemo(() => qrDepuisUri(enrolement.uri), [enrolement]);

  async function confirmer() {
    if (code.length !== 6 || enCours) return;
    setErreur(null);
    setEnCours(true);
    const { erreur: err } = await confirmerEnrolementTotp(enrolement.factorId, code);
    setEnCours(false);
    if (err) setErreur(err);
    else onFait();
  }

  return (
    <Fenetre
      titre="Activer la double authentification" onFermer={onFermer} onEnvoyer={() => void confirmer()} bloquee={enCours}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours} disabled={code.length !== 6}>Activer la 2FA</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>
          Scannez ce code dans votre application d’authentification, puis saisissez le code à 6 chiffres affiché pour
          terminer.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element -- QR généré en mémoire (data URL), pas un asset */}
        <img className="vt-qr" src={qr} alt="QR code à scanner dans votre application d’authentification" width={176} height={176} />
        <div>
          <p className="vt-legende">Saisie manuelle, si le scan est impossible</p>
          <code className="vt-secret">{enrolement.secret}</code>
        </div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ
          libelle="Code à 6 chiffres" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />
      </div>
    </Fenetre>
  );
}
