"use client";

import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import BandeauAllergies, { bandeauCollant, RappelAllergies } from "@/components/medecin/fiche/BandeauAllergies";
import CarteIdentite from "@/components/medecin/fiche/CarteIdentite";
import CarteRendezVous from "@/components/medecin/fiche/CarteRendezVous";
import { SignalerSaisie, type ContexteFiche } from "@/components/medecin/fiche/contexte";
import { AttenteModule, MODULE_PAR_DEFAUT, MODULES, useNombresModules } from "@/components/medecin/fiche/modules";
import PanneauPatientsDuJour from "@/components/medecin/fiche/PanneauPatientsDuJour";
import InfosMedicales from "@/components/medecin/InfosMedicales";
import MedecinShell from "@/components/medecin/MedecinShell";
import PaletteCommandes, { type ActionPalette } from "@/components/medecin/PaletteCommandes";
import { Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide } from "@/components/vitalis/base";
import { Onglets } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import GardeSaisie from "@/components/vitalis/garde";
import { ArrowLeft, ArrowRight, Phone, Plus, Users } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { lirePatientCle, useContextePro, useDossierPatient } from "@/lib/pro";
import { numeroComposable } from "@/lib/rdv-utils";
import { useSignauxAbsence } from "@/lib/suivi-absence-donnees";

/*
 * Dossier d'un patient, côté médecin.
 *
 * La page ne porte que le cadre : l'en-tête, les allergies, la colonne de
 * gauche (identité, bloc médical, rendez-vous) et une zone de travail dont les
 * modules sont déclarés dans components/medecin/fiche/modules.tsx.
 *
 * L'onglet ouvert vit dans l'URL (`?tab=`) : un lien, un rafraîchissement ou
 * une notification rouvrent le bon. L'écriture passe par
 * `history.replaceState`, que Next répercute sur `useSearchParams` sans
 * aller-retour serveur.
 *
 * Une seule interface pour toutes les largeurs. Dès 1024 px, la colonne de
 * gauche est toujours visible et les onglets sont les modules ; en dessous,
 * « Patient » et « Rendez-vous » deviennent deux onglets de plus. Sans `?tab`,
 * le téléphone ouvre sur « Patient », l'ordinateur sur le premier module.
 */

const LARGE = "(min-width: 1024px)";

function useDeuxColonnes() {
  return useSyncExternalStore(
    (rappel) => {
      const media = window.matchMedia(LARGE);
      media.addEventListener("change", rappel);
      return () => media.removeEventListener("change", rappel);
    },
    () => window.matchMedia(LARGE).matches,
    () => true
  );
}

/** Onglets propres au téléphone : sur ordinateur, ils sont toujours affichés. */
const VUES_COLONNE = [
  { id: "patient", libelle: "Patient" },
  { id: "rdv", libelle: "Rendez-vous" },
];

const idPanneau = (id: string) => `panneau-fiche-${id}`;

/** « /espace-medecin/patients/c-… » → « c-… » ; null hors de cette route. */
function cleDepuisChemin(chemin: string | null): string | null {
  const m = chemin?.match(/^\/espace-medecin\/patients\/([^/?#]+)/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

export default function DossierPatientMedecin({ params }: { params: Promise<{ cle: string }> }) {
  // `useSearchParams` exige une frontière Suspense.
  return (
    <Suspense fallback={<MedecinShell reserveAuMedecin refondu><AttenteModule /></MedecinShell>}>
      <CadreDossier params={params} />
    </Suspense>
  );
}

function CadreDossier({ params }: { params: Promise<{ cle: string }> }) {
  const { cle: cleRoute } = use(params);
  const { medecinId } = useContextePro();
  const recherche = useSearchParams();
  // Rendez-vous ouvert depuis une carte du tableau de bord : le panneau du
  // jour montrera CE rendez-vous pour le patient concerné.
  const rdvActif = recherche.get("rdv") ?? undefined;

  /*
   * Le dossier affiché suit l'URL, pas seulement le paramètre de route : le
   * panneau des patients du jour change de patient par `history.pushState`,
   * que Next répercute sur `usePathname` sans aller-retour serveur. La page,
   * la coquille et le panneau restent en place ; seule la fiche est remontée
   * (clé `key`), avec un état neuf — exactement comme une ouverture directe :
   * rien du patient précédent ne peut y rester.
   */
  const chemin = usePathname();
  const cle = cleDepuisChemin(chemin) ?? cleRoute;

  /* ---------- Saisies non enregistrées : on ne quitte pas sans demander ---------- */
  const [saisies, setSaisies] = useState<string[]>([]);
  const signalerSaisie = useCallback(
    (source: string, enCours: boolean) =>
      setSaisies((s) => (s.includes(source) === enCours ? s : enCours ? [...s, source] : s.filter((x) => x !== source))),
    []
  );
  const saisieEnCours = saisies.length > 0;
  const [depart, setDepart] = useState<{ partir: () => void } | null>(null);
  const demander = useCallback((partir: () => void) => setDepart({ partir }), []);
  useGardeRetour(saisieEnCours, demander);
  const quitter = useCallback(
    (partir: () => void) => (saisieEnCours ? demander(partir) : partir()),
    [saisieEnCours, demander]
  );

  const choisirPatient = useCallback(
    (nouvelle: string) => {
      if (nouvelle === cle) return;
      quitter(() => {
        // L'onglet ouvert (`?tab=`) est conservé ; le `?rdv` du patient qu'on
        // quitte est retiré — il ne vaut que pour le dossier d'où l'on vient.
        const parametres = new URLSearchParams(window.location.search);
        parametres.delete("rdv");
        const suffixe = parametres.toString();
        window.history.pushState(
          null, "", `/espace-medecin/patients/${encodeURIComponent(nouvelle)}${suffixe ? `?${suffixe}` : ""}`
        );
        const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduit ? "auto" : "smooth" });
      });
    },
    [cle, quitter]
  );

  return (
    <MedecinShell reserveAuMedecin refondu>
      <SignalerSaisie value={signalerSaisie}>
        <div className="vt-dossier">
          <PanneauPatientsDuJour medecinId={medecinId ?? undefined} cleActive={cle} onChoisir={choisirPatient} rdvActif={rdvActif} />
          <FichePatient key={cle} cle={cle} quitter={quitter} />
        </div>
      </SignalerSaisie>
      <GardeSaisie active={saisieEnCours} titre={QUITTER.titre} action={QUITTER.action}>{QUITTER.texte}</GardeSaisie>
      {depart && (
        <Confirmation
          destructif titre={QUITTER.titre} action={QUITTER.action} annuler="Continuer à écrire"
          onConfirmer={depart.partir} onFermer={() => setDepart(null)}
        >
          {QUITTER.texte}
        </Confirmation>
      )}
    </MedecinShell>
  );
}

const QUITTER = {
  titre: "Abandonner la saisie en cours ?",
  action: "Abandonner la saisie",
  texte: "Ce que vous avez écrit dans ce dossier n’est ni enregistré ni envoyé. Si vous continuez, ce sera perdu.",
};

/** Ce que cette page emploie de l'API Navigation, que TypeScript ne décrit pas encore. */
interface DepartNavigation extends Event {
  navigationType: string;
  destination: { key: string };
}
interface ApiNavigation extends EventTarget {
  traverseTo: (cle: string) => unknown;
}

/**
 * Bouton « précédent » (ou « suivant ») du navigateur pendant une saisie.
 * L'API Navigation permet d'annuler le départ avant qu'il n'ait lieu ; sur
 * `popstate`, Next a déjà changé de page. Un navigateur sans cette API part sans
 * demander. Le retour vers un autre document relève de `beforeunload`.
 */
function useGardeRetour(active: boolean, demander: (partir: () => void) => void) {
  useEffect(() => {
    const { navigation } = window as { navigation?: ApiNavigation };
    if (!active || !navigation) return;
    let libre = false;
    const auDepart = (evenement: Event) => {
      const e = evenement as DepartNavigation;
      if (libre || e.navigationType !== "traverse" || !e.cancelable) return;
      const { key } = e.destination;
      e.preventDefault();
      demander(() => {
        libre = true;
        navigation.traverseTo(key);
      });
    };
    navigation.addEventListener("navigate", auDepart);
    return () => navigation.removeEventListener("navigate", auDepart);
  }, [active, demander]);
}

function FichePatient({ cle, quitter }: { cle: string; quitter: (partir: () => void) => void }) {
  /* `medecinId` et non `medecin` : la fiche n'a besoin que de l'identifiant,
     publié dès qu'il est connu, bien avant l'objet complet. */
  const { medecinId, medecin, role } = useContextePro();
  const {
    dossier, chargement, erreur, recharger, chargementRdvs, erreurRdvs, rechargerRdvs, relireInfos,
  } = useDossierPatient(cle, medecinId ?? undefined);
  const { signaux, erreur: signauxPerdus } = useSignauxAbsence(medecinId ?? undefined);
  const recherche = useSearchParams();
  const router = useRouter();
  const deuxColonnes = useDeuxColonnes();

  const { type, id } = lirePatientCle(cle);
  // Une fiche sans compte n'a pas d'espace patient : aucun document, aucun message.
  const pour = useMemo(
    () => (type === "compte" ? { patientId: id } : type === "proche" ? { procheId: id } : undefined),
    [type, id]
  );
  const nomComplet = dossier ? `${dossier.prenom} ${dossier.nom}`.trim() : "";

  /* ---------- Révisions : un module signale qu'il a écrit ---------- */
  const [revisions, setRevisions] = useState<Record<string, number>>({});
  const signalerChangement = useCallback(
    (module: string) => setRevisions((r) => ({ ...r, [module]: (r[module] ?? 0) + 1 })),
    []
  );

  const ctx: ContexteFiche = {
    cle, pour, dossier, chargementRdvs, erreurRdvs, rechargerRdvs, relireInfos, nomComplet,
    medecinId: medecinId ?? null,
    medecin: medecin
      ? { nom: `${medecin.civilite} ${medecin.prenom} ${medecin.nom}`.trim(), specialite: medecin.specialite }
      : null,
    role,
    annoncer: (message) => notifier(message),
    signalerEchec: (message) => notifier(message, "erreur"),
    revision: (module) => revisions[module] ?? 0,
    signalerChangement,
  };
  const nombres = useNombresModules(ctx);

  /* ---------- Modules permis et onglet courant ---------- */

  // Tant que le rôle n'est pas connu, on ne retire rien : les onglets ne
  // doivent pas clignoter. La RLS ne laisse rien passer entre-temps.
  const modules = MODULES.filter((m) => role === null || !m.permission || m.permission(ctx));
  const estModule = (v: string) => modules.some((m) => m.id === v);
  const demande = recherche.get("tab") ?? "";
  const moduleActif = estModule(demande) ? demande : estModule(MODULE_PAR_DEFAUT) ? MODULE_PAR_DEFAUT : (modules[0]?.id ?? "");
  const vue = deuxColonnes || estModule(demande) ? moduleActif : VUES_COLONNE.some((v) => v.id === demande) ? demande : "patient";

  /* Les modules déjà ouverts restent montés (masqués) : y revenir ne recharge
     ni leur code ni leurs données, et garde un message commencé. */
  const [visites, setVisites] = useState<string[]>([]);
  const monte = (m: string) => m === moduleActif || visites.includes(m);

  function choisir(nouvelle: string) {
    const parametres = new URLSearchParams(window.location.search);
    parametres.set("tab", nouvelle);
    window.history.replaceState(null, "", `?${parametres.toString()}`);
    setVisites((v) => [...new Set([...v, moduleActif, nouvelle])]);
  }

  const rubriques = [...VUES_COLONNE, ...modules.map((m) => ({ id: m.id, libelle: m.libelleCourt }))];
  const onglets = (deuxColonnes ? modules : rubriques).map((o) => ({
    cle: o.id, libelle: o.libelle, nombre: nombres[o.id] || undefined,
  }));
  /** Un panneau d'onglet, ou une simple zone quand il est toujours affiché. */
  const panneau = (cible: string, libelle: string, onglet: boolean) => ({
    id: idPanneau(cible),
    hidden: onglet && vue !== cible,
    ...(onglet ? { role: "tabpanel", "aria-label": libelle } : {}),
  });

  const lienAppel = useRef<HTMLAnchorElement>(null);

  /* Palette (Ctrl/Cmd + K) : les gestes de CET écran, rien d'autre. */
  const nouveauRdv = `/espace-medecin/nouveau-rdv?patient=${encodeURIComponent(cle)}`;
  const telephone = dossier?.telephone ? `tel:${numeroComposable(dossier.telephone)}` : null;
  const actions: ActionPalette[] = [
    { id: "rdv", groupe: "Actions", icone: Plus, label: "Nouveau RDV pour ce patient", run: () => quitter(() => router.push(nouveauRdv)) },
    ...(telephone
      ? [{ id: "appel", groupe: "Actions", icone: Phone, label: "Appeler le patient", sous: dossier?.telephone, run: () => lienAppel.current?.click() }]
      : []),
    ...rubriques.map((r) => ({
      id: `section-${r.id}`, groupe: "Aller à la section", icone: ArrowRight, label: r.libelle, run: () => choisir(r.id),
    })),
  ];

  const retour = <Link href="/espace-medecin/patients" className="vt-retour"><ArrowLeft taille={16} />Mes patients</Link>;

  if (!chargement && !dossier) {
    return (
      <div className="vt-dossier-fiche">
        {retour}
        <EnTetePage titre="Dossier" />
        <Carte corps={false}>
          {erreur
            ? <EtatErreur titre="Le dossier n’a pas pu être lu" reessayer={recharger} />
            : <EtatVide icone={Users} titre="Dossier introuvable">Il n’existe pas, ou il est hors de votre patientèle.</EtatVide>}
        </Carte>
      </div>
    );
  }

  const collant = bandeauCollant(dossier);
  const allergies = <BandeauAllergies dossier={dossier} onRelire={relireInfos} />;

  return (
    <div className="vt-dossier-fiche">
      {retour}
      <EnTetePage titre={nomComplet || "Chargement…"} description="Dossier clinique, ordonnances et suivi du patient">
        {dossier && (
          <>
            <PaletteCommandes actions={actions} libelle="Rechercher une action de la fiche…" />
            {telephone
              ? <a ref={lienAppel} href={telephone} className="vt-btn vt-btn-secondaire"><Phone taille={16} trait={2} />Appeler</a>
              : <Bouton icone={Phone} disabled>Sans numéro</Bouton>}
            <BoutonLien niveau="principal" icone={Plus} href={nouveauRdv}>Nouveau RDV</BoutonLien>
          </>
        )}
      </EnTetePage>

      {!collant && allergies}
      <div className="vt-carte vt-dossier-tete">
        {collant ? allergies : <RappelAllergies nombre={dossier?.infos?.allergies.length ?? 0} />}
        <Onglets libelle="Rubriques du dossier" onglets={onglets} valeur={vue} onChange={choisir} idPanneau={idPanneau} />
      </div>

      <div className="vt-dossier-colonnes">
        <div className="vt-pile" hidden={!deuxColonnes && estModule(vue)}>
          <div className="vt-pile" {...panneau("patient", "Patient", !deuxColonnes)}>
            <CarteIdentite dossier={dossier} signal={signaux.get(cle)} signalPerdu={signauxPerdus} />
            <InfosMedicales
              dossier={dossier} modifiable={role === "medecin"} onRelire={relireInfos}
              onEnregistre={async () => {
                await relireInfos();
                notifier("Informations médicales enregistrées.");
              }}
            />
          </div>
          <div {...panneau("rdv", "Rendez-vous", !deuxColonnes)}>
            <CarteRendezVous rdvs={dossier?.rdvs ?? []} chargement={chargementRdvs} erreur={erreurRdvs} recharger={rechargerRdvs} />
          </div>
        </div>

        <div hidden={!estModule(vue)}>
          {modules.filter((m) => monte(m.id)).map((m) => (
            // Le contenu reçoit le focus après Tab depuis l'onglet, comme le prévoit le motif ARIA.
            <div key={m.id} {...panneau(m.id, m.libelle, true)} tabIndex={0} className="vt-dossier-module">
              <m.Composant ctx={ctx} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
