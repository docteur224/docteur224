"use client";

import Link from "next/link";
import { useState } from "react";
import CoteAuth from "@/components/site/CoteAuth";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import Footer from "@/components/site/Footer";
import Logo from "@/components/site/Logo";
import ChampMotDePasse from "@/components/site/ChampMotDePasse";
import TopNav from "@/components/site/TopNav";
import ConnexionTelephone, { useConnexionTelephone } from "@/components/auth/ConnexionTelephone";
import SelecteurIdentifiant, { useModeIdentifiant } from "@/components/auth/SelecteurIdentifiant";
import { refuserSession, seConnecter } from "@/lib/auth";

/*
 * Connexion — authentification réelle Supabase.
 *
 * Un seul formulaire, sans sélecteur de rôle : la redirection suit le rôle
 * réel du compte, lu dans `utilisateurs`. Les cinq onglets « Je me connecte en
 * tant que » de la maquette ne décidaient rien — un cabinet qui cliquait
 * « Clinique » arrivait au même endroit — et ils ignoraient le rôle
 * `assistant`, qui n'y figurait pas.
 *
 * Cet écran est la porte du public : il ne délivre PAS de session
 * administrateur. Un compte admin qui s'y identifie voit sa session refermée
 * aussitôt et se fait renvoyer vers /espace-admin/connexion.
 */

/**
 * `?retour=…` : l'écran d'où l'on venait, pour y revenir après connexion.
 * Lu au moment du clic, pas par useSearchParams : celui-ci exigeait un
 * <Suspense> dont le repli était un SECOND formulaire, remplacé une fraction
 * de seconde plus tard — ce qu'on y avait tapé, et surtout ce que le
 * gestionnaire de mots de passe y avait rempli, disparaissait.
 */
function cibleRetour(): string | null {
  const retour = new URLSearchParams(window.location.search).get("retour");
  // Uniquement un chemin interne : un `retour` absolu servirait de rebond
  // vers un site tiers depuis notre page de connexion.
  return retour?.startsWith("/") && !retour.startsWith("//") ? retour : null;
}

export default function Connexion() {
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [renvoiAdmin, setRenvoiAdmin] = useState(false);
  const [enCours, setEnCours] = useState(false);
  // Onglet Téléphone : numéro + code PIN (components/auth/ConnexionTelephone).
  const [mode, setMode] = useModeIdentifiant();
  const telephone = useConnexionTelephone((cible) => cibleRetour() ?? cible);

  async function connecter() {
    if (enCours) return;
    setErreur(null);
    setRenvoiAdmin(false);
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
    // Un administrateur n'obtient pas de session par la porte du public : la
    // session tout juste ouverte est refermée avant toute navigation.
    if (res.role === "admin") {
      await refuserSession();
      setEnCours(false);
      setErreur("Les comptes administrateurs se connectent depuis la console d’administration.");
      setRenvoiAdmin(true);
      return;
    }
    /*
     * Navigation COMPLÈTE, pas un router.push : la session vient d'être
     * écrite dans les cookies, et une navigation côté client peut atteindre
     * la route protégée avant que le serveur (le proxy) ne voie ce cookie —
     * il renvoyait alors vers /connexion, session en poche. Le rechargement
     * garantit que le serveur lit la session, et repart de zéro pour tous les
     * caches de module (profil, notifications) — ce qui importe quand on se
     * connecte à un autre compte sur le même appareil.
     */
    window.location.assign(cibleRetour() ?? res.cible!);
  }

  const champ =
    "mb-3 w-full rounded-xl border border-line bg-white p-[14px] text-sm outline-none focus:border-teal";

  const messageErreur = erreur && (
    <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-600">
      {erreur}
      {renvoiAdmin && (
        <>
          {" "}
          <Link href="/espace-admin/connexion" className="underline">
            Aller à la console d’administration
          </Link>
        </>
      )}
    </p>
  );

  return (
    <div className="flex min-h-screen flex-col bg-bg md:bg-white">
      <TopNav />

      {/* ================= VERSION MOBILE ================= */}
      {/* Barre réduite au retour : sans elle, l'écran de connexion mobile
          n'offrait aucun chemin vers l'accueil. */}
      <EnTeteMobile retour="/" actions={false} />
      <div className="authwrap md:hidden">
        <Logo variante="compact" hauteur={72} lien={null} className="mx-auto mb-5 block w-fit" />
        <h2 style={{ marginBottom: 4 }}>Connexion</h2>
        <div className="sub">Accédez à votre espace Docteur 224.</div>
        <SelecteurIdentifiant mode={mode} onChange={setMode} mobile />
        {mode === "telephone" ? (
          <ConnexionTelephone p={telephone} mobile />
        ) : (
          <>
        {messageErreur}
        <input
          className="inp"
          placeholder="vous@exemple.com"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <ChampMotDePasse
          valeur={motDePasse}
          onChange={setMotDePasse}
          autoComplete="current-password"
          ariaLabel="Mot de passe"
          onKeyDown={(e) => e.key === "Enter" && connecter()}
          mobile
        />
        <div style={{ textAlign: "right", margin: "-4px 0 12px" }}>
          <Link
            href="/mot-de-passe-oublie"
            style={{ color: "var(--teal)", fontSize: 12.5, fontWeight: 700 }}
          >
            Mot de passe oublié ?
          </Link>
        </div>
        <button type="button" className="btn block w-full" onClick={connecter} disabled={enCours}>
          {enCours ? "Connexion…" : "S'identifier"}
        </button>
          </>
        )}
        {/* Carte « Créer un compte » : toute la tuile est cliquable et mène à
            l'inscription, avec l'illustration à droite (cf. maquette). */}
        <Link
          href="/inscription"
          className="mt-[18px] flex items-center gap-3 overflow-hidden rounded-2xl bg-teal-soft p-4 no-underline"
        >
          <span className="flex-1">
            <span className="block text-[13px] text-ink">Pas encore de compte ?</span>
            <span className="mt-0.5 block text-[16px] font-extrabold text-teal">
              Créer un compte
            </span>
          </span>
          <img
            src="/illustrations/creer-compte.jpg"
            alt=""
            aria-hidden
            className="h-[92px] w-[92px] flex-none rounded-xl object-cover"
          />
        </Link>
      </div>

      {/* ================= VERSION WEB ================= */}
      <div className="hidden flex-1 bg-white md:grid lg:grid-cols-2">
        <div className="flex flex-col justify-center px-6 py-10 sm:px-[50px] sm:py-[54px]">
          <div className="mx-auto w-full max-w-[520px]">
            <Logo variante="compact" hauteur={86} lien={null} className="mx-auto mb-7 block w-fit" />
            <h3 className="text-[22px] font-extrabold tracking-[-0.3px]">Connexion à mon compte</h3>
            <p className="mb-6 mt-1.5 text-[13.5px] text-muted">
              Patients et professionnels : le même formulaire. Vous arrivez directement dans votre
              espace.
            </p>
            <SelecteurIdentifiant mode={mode} onChange={setMode} />
            {mode === "telephone" ? (
              <ConnexionTelephone p={telephone} />
            ) : (
              <>
            {messageErreur}
            <label className="mb-1.5 mt-0.5 block text-[12.5px] font-bold text-ink">E-mail</label>
            <input
              className={champ}
              placeholder="vous@exemple.com"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <label className="mb-1.5 mt-0.5 block text-[12.5px] font-bold text-ink">Mot de passe</label>
            <ChampMotDePasse
              valeur={motDePasse}
              onChange={setMotDePasse}
              autoComplete="current-password"
              ariaLabel="Mot de passe"
              onKeyDown={(e) => e.key === "Enter" && connecter()}
            />
            <div className="-mt-1.5 mb-3 text-right">
              <Link href="/mot-de-passe-oublie" className="text-xs font-bold text-teal">
                Mot de passe oublié ?
              </Link>
            </div>
            <button
              type="button"
              onClick={connecter}
              disabled={enCours}
              className="ui-btn flex w-full items-center justify-center gap-2 rounded-[11px] bg-teal px-6 py-[14px] text-[15px] font-bold text-white hover:bg-[#2790bc] disabled:opacity-60"
            >
              {enCours ? "Connexion…" : "S'identifier"}
            </button>
              </>
            )}
            <div className="mt-[18px] text-center text-[13px] text-muted">
              Pas encore de compte ?{" "}
              <Link href="/inscription" className="font-bold text-teal">
                S&apos;inscrire
              </Link>
            </div>
          </div>
        </div>
        <CoteAuth
          kicker="Votre espace santé"
          titre="Heureux de vous revoir."
          texte="Connectez-vous pour retrouver vos rendez-vous, vos médecins et vos échanges sécurisés."
          points={[
            { icone: "📅", texte: "Vos rendez-vous vous attendent" },
            { icone: "💬", texte: "Messagerie sécurisée" },
            { icone: "🔒", texte: "Vos données protégées" },
          ]}
        />
      </div>

      <Footer />
    </div>
  );
}
