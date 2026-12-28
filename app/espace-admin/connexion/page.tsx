"use client";

import { useState } from "react";
import Link from "next/link";
import { LogoConsole } from "@/components/admin/EnTeteConsole";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, MotDePasse } from "@/components/vitalis/champs";
import { seConnecter } from "@/lib/auth";
import { aBesoinDeSecondFacteur, annulerSecondFacteur, verifierSecondFacteur } from "@/lib/mfa";

/*
 * Porte d'entrée de la console d'administration.
 *
 * /connexion sert les cinq rôles du site et n'affiche aucun onglet « Admin » :
 * un administrateur devait donc passer par un écran qui ne parle pas de lui.
 * Cet écran-ci ne fait qu'une chose, et il refuse explicitement les comptes
 * qui ne sont pas administrateurs au lieu de les envoyer ailleurs sans un mot.
 *
 * Il vit sous /espace-admin mais n'est PAS enveloppé dans AdminShell : sinon
 * la garde de rôle le renverrait ici en boucle. Le layout du dossier ne pose
 * que le titre de page, il n'ajoute aucune coquille.
 */
export default function ConnexionAdmin() {
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [espacePropose, setEspacePropose] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Deuxième facteur : affiché seulement si le compte en a un de vérifié. Tant
  // qu'il n'est pas franchi, on ne navigue pas vers la console.
  const [etape2fa, setEtape2fa] = useState(false);
  const [code2fa, setCode2fa] = useState("");

  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- rechargement voulu après connexion (session fraîche dans les cookies, caches de module remis à zéro)
  const entrer = () => window.location.assign("/espace-admin");

  async function connecter() {
    if (enCours) return;
    setErreur(null);
    setEspacePropose(null);
    if (!email || !motDePasse) {
      setErreur("Renseignez votre e-mail et votre mot de passe.");
      return;
    }
    setEnCours(true);
    const res = await seConnecter(email.trim(), motDePasse);
    if (res.erreur) {
      setEnCours(false);
      setErreur(res.erreur);
      return;
    }
    // Le compte est valide mais n'est pas administrateur : on le dit, et on
    // propose son espace. Pas de déconnexion forcée — la session obtenue est
    // légitime, elle n'a simplement rien à faire ici (symétrique du refus
    // opposé aux administrateurs sur /connexion).
    if (res.role !== "admin") {
      setEnCours(false);
      setErreur("Ce compte n'est pas un compte administrateur.");
      setEspacePropose(res.cible ?? null);
      return;
    }
    // Le mot de passe est bon. Si ce compte a un deuxième facteur, la session
    // n'est encore qu'au premier niveau : on demande le code AVANT d'entrer.
    if (await aBesoinDeSecondFacteur()) {
      setEnCours(false);
      setCode2fa("");
      setEtape2fa(true);
      return;
    }
    entrer();
  }

  async function valider2fa() {
    if (enCours || code2fa.length !== 6) return;
    setErreur(null);
    setEnCours(true);
    const { erreur: err } = await verifierSecondFacteur(code2fa);
    if (err) {
      setEnCours(false);
      setErreur(err);
      return;
    }
    entrer();
  }

  async function annuler2fa() {
    // On referme la session restée au premier facteur et on revient au départ.
    await annulerSecondFacteur();
    setEtape2fa(false);
    setCode2fa("");
    setMotDePasse("");
    setErreur(null);
  }

  const alerte = erreur && (
    <Message ton="danger" annonce>
      {erreur}
      {espacePropose && <> <Link href={espacePropose} className="vt-lien">Accéder à votre espace</Link></>}
    </Message>
  );

  return (
    <main className="vt-connexion">
      <Link href="/" aria-label="Docteur 224, accueil du site"><LogoConsole dessin="horizontal" largeur={204} hauteur={60} /></Link>
      <div className="vt-carte">
        {etape2fa ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void valider2fa();
            }}
          >
            <div>
              <h1>Console d’administration</h1>
              <p className="vt-attenue">Vérification en deux étapes</p>
            </div>
            {alerte}
            <p>
              Ce compte est protégé par un deuxième facteur. Saisissez le code à 6&nbsp;chiffres affiché par votre
              application d’authentification.
            </p>
            <div className="vt-code">
              <Champ
                libelle="Code de vérification" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6}
                value={code2fa} onChange={(e) => setCode2fa(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
            <Bouton type="submit" niveau="principal" enCours={enCours} disabled={code2fa.length !== 6}>Vérifier et accéder</Bouton>
            <Bouton niveau="tertiaire" disabled={enCours} onClick={() => void annuler2fa()}>Revenir à la connexion</Bouton>
          </form>
        ) : (
          <>
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void connecter();
              }}
            >
              <div>
                <h1>Console d’administration</h1>
                <p className="vt-attenue">Accès réservé aux administrateurs</p>
              </div>
              {alerte}
              <Champ
                libelle="E-mail" type="email" autoComplete="username" placeholder="vous@docteur224.com" value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <MotDePasse
                libelle="Mot de passe" autoComplete="current-password" value={motDePasse}
                onChange={(e) => setMotDePasse(e.target.value)}
                // Même écran que pour les autres rôles : le lien reçu renvoie
                // vers cette console une fois le mot de passe changé.
                aide={<Link href="/mot-de-passe-oublie" className="vt-lien">Mot de passe oublié ?</Link>}
              />
              <Bouton type="submit" niveau="principal" enCours={enCours}>Accéder à la console</Bouton>
              <p className="vt-meta">Connexion sécurisée. Les accès à la console sont journalisés.</p>
            </form>
            <p className="vt-connexion-pied">
              Vous n’êtes pas administrateur ? <Link href="/connexion" className="vt-lien">Connexion habituelle</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
