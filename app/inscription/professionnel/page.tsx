"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import CartePromo from "@/components/auth/CartePromo";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import CaseCocher from "@/components/site/CaseCocher";
import Footer from "@/components/site/Footer";
import TopNav from "@/components/site/TopNav";
import CoteAuth from "@/components/site/CoteAuth";
import FauxCaptcha from "@/components/site/FauxCaptcha";
import ChampCommune from "@/components/site/ChampCommune";
import ChampMotDePasse from "@/components/site/ChampMotDePasse";
import ChampTelephoneGN from "@/components/site/ChampTelephoneGN";
import { inscrireProfessionnel } from "@/lib/auth";
import { trierParDemande } from "@/lib/catalogue-specialites";
import { creerClientNavigateur } from "@/lib/supabase/client";
import WizardSteps from "@/components/inscription/WizardSteps";
import { etapesPour, useParcoursInscription } from "@/lib/inscription-pro";
import { MESSAGE_TELEPHONE_GN, telephoneGuineenValide } from "@/lib/telephone";
import { CIVILITES } from "@/lib/civilites";
import {
  GROUPES_TYPES_ETABLISSEMENT,
  TYPE_ETABLISSEMENT_DEFAUT,
  trouverTypeEtablissement,
} from "@/lib/types-etablissement";

/*
 * Inscription professionnel — étape 1 (« Compte ») du parcours multi-étapes :
 * praticien → `utilisateurs` + `medecins` (statut en_attente, validé par
 * l'admin) ; clinique/hôpital/cabinet → `utilisateurs` + `etablissements`.
 * Le compte est créé immédiatement puis les étapes suivantes
 * (/inscription/professionnel/etapes/…) complètent le dossier — le parcours
 * est donc reprenable à tout moment. Un pro connecté en cours de parcours
 * est renvoyé directement à son étape courante.
 */

/*
 * Deux profils seulement, parce que le reste du parcours n'en connaît que
 * deux : `typeCompte` vaut « medecin » ou « etablissement », et rien
 * d'autre. Les quatre anciens onglets (Praticien / Clinique / Hôpital /
 * Cabinet) ne faisaient varier qu'un libellé et une chaîne `type` — devenue
 * ici un menu déroulant, qui couvre les vingt structures de santé guinéennes
 * au lieu de trois.
 */
type Profil = "praticien" | "etablissement";

const ONGLETS: { id: Profil; nom: string }[] = [
  { id: "praticien", nom: "🩺 Praticien" },
  { id: "etablissement", nom: "🏥 Établissement de santé" },
];

interface Reference {
  id: string;
  nom: string;
}

export default function InscriptionProfessionnel() {
  const router = useRouter();
  const [profil, setProfil] = useState<Profil>("praticien");
  const praticien = profil === "praticien";

  // Reprise : un professionnel connecté dont le parcours n'est pas terminé
  // est renvoyé directement à son étape courante.
  const parcours = useParcoursInscription();
  useEffect(() => {
    if (!parcours.chargement && parcours.role && parcours.etape) {
      router.replace(`/inscription/professionnel/etapes/${parcours.etape}`);
    }
  }, [parcours.chargement, parcours.role, parcours.etape, router]);

  const [specialites, setSpecialites] = useState<Reference[]>([]);
  const [villes, setVilles] = useState<Reference[]>([]);
  useEffect(() => {
    const supabase = creerClientNavigateur();
    supabase
      .from("specialites")
      .select("id,nom")
      // Les plus consultées en tête plutôt que par ordre alphabétique : sur
      // 76 entrées, un médecin généraliste ne doit pas dérouler jusqu'au M.
      .then(({ data }) => setSpecialites(trierParDemande(data ?? [], (s) => s.nom)));
    supabase.from("villes").select("id,nom").order("nom").then(({ data }) => setVilles(data ?? []));
  }, []);

  const [civilite, setCivilite] = useState("Dr");
  const [nom, setNom] = useState("");
  const [prenom, setPrenom] = useState("");
  const [typeEtablissement, setTypeEtablissement] = useState(TYPE_ETABLISSEMENT_DEFAUT);
  const [nomEtablissement, setNomEtablissement] = useState("");
  const [specialiteId, setSpecialiteId] = useState("");
  const [villeId, setVilleId] = useState("");
  const [commune, setCommune] = useState("");
  const [telephone, setTelephone] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [conditions, setConditions] = useState(false);
  const [captcha, setCaptcha] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  // La ville pilote la liste des communes ; tant qu'aucune n'est choisie,
  // c'est la première du référentiel qui sera envoyée (comportement du
  // menu déroulant, dont l'option affichée est la première).
  const villeChoisie = villeId || villes[0]?.id;

  // L'exemple suit le type choisi : « Ex. Hôpital Donka » n'aide pas un poste
  // de santé à nommer sa structure.
  const exempleNom = trouverTypeEtablissement(typeEtablissement)?.exemple ?? "";

  /*
   * Le bouton « Continuer » reste grisé tant que le dossier n'est pas
   * complet : conditions acceptées, captcha coché, mot de passe confirmé
   * et numéro guinéen valide. Les vérifications de `creerCompte` sont
   * conservées — elles portent le message d'erreur, et un bouton grisé
   * n'explique jamais ce qui manque.
   */
  const identiteOk = praticien ? !!nom.trim() && !!prenom.trim() : !!nomEtablissement.trim();
  const motDePasseOk = motDePasse.length >= 8 && motDePasse === confirmation;
  const peutContinuer =
    identiteOk &&
    telephoneGuineenValide(telephone) &&
    !!email.trim() &&
    motDePasseOk &&
    conditions &&
    captcha;

  async function creerCompte() {
    if (enCours) return;
    setErreur(null);
    if (praticien && (!nom || !prenom)) return setErreur("Renseignez votre nom et votre prénom.");
    if (!praticien && !nomEtablissement) return setErreur("Renseignez le nom de l'établissement.");
    if (!telephone || !email || !motDePasse) return setErreur("Remplissez tous les champs obligatoires.");
    if (!telephoneGuineenValide(telephone)) return setErreur(MESSAGE_TELEPHONE_GN);
    if (motDePasse.length < 8) return setErreur("Le mot de passe doit contenir au moins 8 caractères.");
    if (motDePasse !== confirmation)
      return setErreur("Les deux mots de passe ne sont pas identiques.");
    if (!conditions)
      return setErreur("Acceptez les conditions d’utilisation pour continuer.");
    if (!captcha) return setErreur("Cochez « Je ne suis pas un robot » pour continuer.");
    setEnCours(true);
    const res = await inscrireProfessionnel({
      typeCompte: praticien ? "medecin" : "etablissement",
      nom: praticien ? nom.trim() : nomEtablissement.trim(),
      prenom: praticien ? prenom.trim() : "Gestion",
      telephone,
      email: email.trim(),
      motDePasse,
      specialiteId: praticien ? specialiteId || specialites[0]?.id : undefined,
      typeEtablissement: praticien ? undefined : typeEtablissement,
      nomEtablissement: praticien ? undefined : nomEtablissement.trim(),
      villeId: villeChoisie,
      commune: commune.trim(),
      civilite: praticien ? civilite : undefined,
    });
    setEnCours(false);
    if (res.erreur) setErreur(res.erreur);
    else router.push(`/inscription/professionnel/etapes/${praticien ? "profil" : "fiche"}`);
  }

  const champ =
    "mb-3 w-full rounded-xl border border-line bg-white p-[14px] text-sm outline-none focus:border-teal";
  const etiquette = "mb-1.5 mt-0.5 block text-[12.5px] font-bold text-ink";

  const messageErreur = erreur && (
    <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-600">
      {erreur}
    </p>
  );

  return (
    <div className="flex min-h-screen flex-col bg-bg md:bg-white">
      <TopNav />
      {/* ================= VERSION MOBILE ================= */}
      <div className="md:hidden">
        <EnTeteMobile retour="/inscription" titre="Compte professionnel" actions={false} />
        <div className="pad">
          <p className="muted" style={{ fontSize: 12, margin: "0 0 12px" }}>
            Sélectionnez votre profil pour commencer.
          </p>
          <div className="rtabs">
            {ONGLETS.map((onglet) => (
              <button
                key={onglet.id}
                type="button"
                onClick={() => setProfil(onglet.id)}
                className={`rtab${profil === onglet.id ? " on" : ""}`}
              >
                {onglet.nom}
              </button>
            ))}
          </div>
          <div className="mb-6 mt-5">
            <WizardSteps steps={etapesPour(praticien ? "medecin" : "etablissement").map((e) => e.label)} current={0}>
              {null}
            </WizardSteps>
          </div>
          {messageErreur}
          {praticien ? (
            <>
              <div className="flabel">Civilité *</div>
              <select className="selm" aria-label="Civilité" value={civilite} onChange={(e) => setCivilite(e.target.value)}>
                {CIVILITES.map((c) => (
                  <option key={c.valeur} value={c.valeur}>{c.label}</option>
                ))}
              </select>
              <div className="fgrid2">
                <div>
                  <div className="flabel">Nom *</div>
                  <input className="inp" placeholder="Nom" value={nom} onChange={(e) => setNom(e.target.value)} />
                </div>
                <div>
                  <div className="flabel">Prénom *</div>
                  <input className="inp" placeholder="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} />
                </div>
              </div>
              <div className="flabel">Spécialité *</div>
              <select className="selm" value={specialiteId} onChange={(e) => setSpecialiteId(e.target.value)}>
                {specialites.map((s) => (
                  <option key={s.id} value={s.id}>{s.nom}</option>
                ))}
              </select>
            </>
          ) : (
            <>
              <div className="abannerm">
                <span aria-hidden>ℹ️</span>
                <div>
                  Vous compléterez le profil détaillé de l&apos;établissement après la création du
                  compte.
                </div>
              </div>
              <div className="flabel">Type d&apos;établissement *</div>
              <select
                className="selm"
                aria-label="Type d'établissement"
                value={typeEtablissement}
                onChange={(e) => setTypeEtablissement(e.target.value)}
              >
                {GROUPES_TYPES_ETABLISSEMENT.map((groupe) => (
                  <optgroup key={groupe.titre} label={groupe.titre}>
                    {groupe.types.map((t) => (
                      <option key={t.valeur} value={t.valeur}>{t.valeur}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <div className="flabel">Nom de l&apos;établissement *</div>
              <input
                className="inp"
                placeholder={`Ex. ${exempleNom}`}
                value={nomEtablissement}
                onChange={(e) => setNomEtablissement(e.target.value)}
              />
            </>
          )}
          <div className="flabel">Commune *</div>
          <ChampCommune mobile villeId={villeChoisie} valeur={commune} onChange={setCommune} />
          <div className="flabel">Ville *</div>
          <select className="selm" value={villeId} onChange={(e) => setVilleId(e.target.value)}>
            {villes.map((v) => (
              <option key={v.id} value={v.id}>{v.nom}</option>
            ))}
          </select>
          <div className="flabel">Téléphone *</div>
          <ChampTelephoneGN mobile valeur={telephone} onChange={setTelephone} />
          <div className="muted" style={{ fontSize: 10.5, margin: "-6px 0 11px" }}>
            Un SMS de vérification sera envoyé à ce numéro.
          </div>
          <div className="flabel">E-mail *</div>
          <input className="inp" placeholder="contact@exemple.com" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="flabel">Mot de passe *</div>
          <ChampMotDePasse
            mobile
            jauge
            regle="Au moins 8 caractères. Une phrase facile à retenir est plus sûre qu'un mot court."
            valeur={motDePasse}
            onChange={setMotDePasse}
            ariaLabel="Mot de passe"
          />
          <div className="flabel">Confirmer le mot de passe *</div>
          <ChampMotDePasse
            mobile
            valeur={confirmation}
            onChange={setConfirmation}
            ariaLabel="Confirmer le mot de passe"
          />
          {confirmation.length > 0 && motDePasse !== confirmation && (
            <p className="text-[11.5px] font-semibold text-red" style={{ margin: "-6px 0 10px" }}>
              Les deux mots de passe ne sont pas identiques.
            </p>
          )}
          <CaseCocher
            texte="J'accepte les conditions d'utilisation et la politique de confidentialité."
            onChange={setConditions}
          />
          <FauxCaptcha onChange={setCaptcha} />
          <button
            type="button"
            className="btn block w-full disabled:opacity-50"
            onClick={creerCompte}
            disabled={enCours || !peutContinuer}
          >
            {enCours ? "Création…" : "Continuer"}
          </button>
          {!peutContinuer && !enCours && (
            <p className="muted" style={{ fontSize: 11, textAlign: "center", margin: "8px 0 0" }}>
              Renseignez tous les champs obligatoires, acceptez les conditions et cochez « Je ne
              suis pas un robot » pour continuer.
            </p>
          )}
          <div className="promo">
            <h4>Élargissez votre patientèle</h4>
            <p>Laissez vos patients prendre rendez-vous en ligne 24h/24.</p>
            <div className="ps">
              <div>
                <b>15 000+</b>
                <small>Patients</small>
              </div>
              <div>
                <b>24/7</b>
                <small>Prise de RDV</small>
              </div>
              <div>
                <b>0 GNF</b>
                <small>Inscription</small>
              </div>
            </div>
          </div>
          <CartePromo
            question="Déjà inscrit ?"
            action="Se connecter"
            href="/connexion"
            className="mt-[18px]"
          />
        </div>
      </div>

      {/* ================= VERSION WEB ================= */}
      <div className="hidden flex-1 bg-white md:grid lg:grid-cols-2">
        <div className="flex flex-col justify-center px-6 py-10 sm:px-[50px] sm:py-[54px]">
          <div className="mx-auto w-full max-w-[520px]">
            <h3 className="text-[22px] font-extrabold tracking-[-0.3px]">
              Créer mon compte professionnel
            </h3>
            <p className="mb-6 mt-1.5 text-[13.5px] text-muted">
              Sélectionnez votre profil pour commencer. Vous compléterez ensuite votre dossier
              étape par étape — reprenable à tout moment.
            </p>
            <div className="mb-[22px] flex flex-wrap gap-2">
              {ONGLETS.map((onglet) => (
                <button
                  key={onglet.id}
                  type="button"
                  onClick={() => setProfil(onglet.id)}
                  className={`rounded-full border-[1.5px] px-4 py-[9px] text-[13px] font-bold ${
                    profil === onglet.id
                      ? "border-blue bg-blue text-white"
                      : "border-line bg-white text-muted"
                  }`}
                >
                  {onglet.nom}
                </button>
              ))}
            </div>
            <div className="mb-7 mt-1">
              <WizardSteps steps={etapesPour(praticien ? "medecin" : "etablissement").map((e) => e.label)} current={0}>
                {null}
              </WizardSteps>
            </div>
            {messageErreur}
            {praticien ? (
              <>
                <label className={etiquette}>Civilité *</label>
                <select className={champ} aria-label="Civilité" value={civilite} onChange={(e) => setCivilite(e.target.value)}>
                  {CIVILITES.map((c) => (
                    <option key={c.valeur} value={c.valeur}>{c.label}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={etiquette}>Nom *</label>
                    <input className={champ} placeholder="Nom" value={nom} onChange={(e) => setNom(e.target.value)} />
                  </div>
                  <div>
                    <label className={etiquette}>Prénom *</label>
                    <input className={champ} placeholder="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} />
                  </div>
                </div>
                <label className={etiquette}>Spécialité *</label>
                <select className={champ} value={specialiteId} onChange={(e) => setSpecialiteId(e.target.value)}>
                  {specialites.map((s) => (
                    <option key={s.id} value={s.id}>{s.nom}</option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <div className="mb-[18px] flex items-start gap-[9px] rounded-xl border border-[#BFE0EF] bg-teal-soft px-[14px] py-3 text-[12.5px] font-semibold leading-relaxed text-blue">
                  <span aria-hidden>ℹ️</span>
                  <div>
                    Vous compléterez le profil détaillé de l’établissement après la création du
                    compte.
                  </div>
                </div>
                <label className={etiquette}>Type d&apos;établissement *</label>
                <select
                  className={champ}
                  aria-label="Type d'établissement"
                  value={typeEtablissement}
                  onChange={(e) => setTypeEtablissement(e.target.value)}
                >
                  {GROUPES_TYPES_ETABLISSEMENT.map((groupe) => (
                    <optgroup key={groupe.titre} label={groupe.titre}>
                      {groupe.types.map((t) => (
                        <option key={t.valeur} value={t.valeur}>{t.valeur}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <label className={etiquette}>Nom de l&apos;établissement *</label>
                <input
                  className={champ}
                  placeholder={`Ex. ${exempleNom}`}
                  value={nomEtablissement}
                  onChange={(e) => setNomEtablissement(e.target.value)}
                />
              </>
            )}
            <label className={etiquette}>Commune *</label>
            <ChampCommune villeId={villeChoisie} valeur={commune} onChange={setCommune} />
            <label className={etiquette}>Ville *</label>
            <select className={champ} value={villeId} onChange={(e) => setVilleId(e.target.value)}>
              {villes.map((v) => (
                <option key={v.id} value={v.id}>{v.nom}</option>
              ))}
            </select>
            <label className={etiquette}>Téléphone *</label>
            <ChampTelephoneGN valeur={telephone} onChange={setTelephone} />
            <p className="-mt-1.5 mb-3 text-[11px] text-muted">
              Un SMS de vérification sera envoyé à ce numéro.
            </p>
            <label className={etiquette}>E-mail *</label>
            <input className={champ} placeholder="contact@exemple.com" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <label className={etiquette}>Mot de passe *</label>
            <ChampMotDePasse
              jauge
              regle="Au moins 8 caractères. Une phrase facile à retenir est plus sûre qu'un mot court."
              valeur={motDePasse}
              onChange={setMotDePasse}
              ariaLabel="Mot de passe"
            />
            <label className={etiquette}>Confirmer le mot de passe *</label>
            <ChampMotDePasse
              valeur={confirmation}
              onChange={setConfirmation}
              ariaLabel="Confirmer le mot de passe"
            />
            {confirmation.length > 0 && motDePasse !== confirmation && (
              <p className="-mt-1.5 mb-3 text-[11.5px] font-semibold text-red">
                Les deux mots de passe ne sont pas identiques.
              </p>
            )}
            <CaseCocher
              texte="J'accepte les conditions d'utilisation et la politique de confidentialité."
              onChange={setConditions}
            />
            <FauxCaptcha onChange={setCaptcha} />
            <button
              type="button"
              onClick={creerCompte}
              disabled={enCours || !peutContinuer}
              className="flex w-full items-center justify-center gap-2 rounded-[11px] bg-teal px-6 py-[14px] text-[15px] font-bold text-white transition-colors hover:bg-[#2790bc] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {enCours ? "Création…" : "Continuer"}
            </button>
            {!peutContinuer && !enCours && (
              <p className="mt-2 text-center text-[11.5px] text-muted">
                Renseignez tous les champs obligatoires, acceptez les conditions et cochez « Je ne
                suis pas un robot » pour continuer.
              </p>
            )}
            <CartePromo
              question="Déjà inscrit ?"
              action="Se connecter"
              href="/connexion"
              className="mt-[18px]"
            />
          </div>
        </div>
        <CoteAuth
          hautAligne
          kicker="Espace professionnel"
          titre="Élargissez votre patientèle."
          texte="Rejoignez Docteur 224 et laissez vos patients prendre rendez-vous en ligne, 24h/24 et 7j/7."
          points={[
            { icone: "👥", texte: "Des milliers de patients" },
            { icone: "📅", texte: "Agenda en ligne 24h/24" },
            { icone: "📈", texte: "Visibilité accrue" },
          ]}
          stats={[
            { valeur: "15 000+", label: "Patients actifs" },
            { valeur: "24/7", label: "Prise de RDV" },
          ]}
        />
      </div>

      <Footer />
    </div>
  );
}
