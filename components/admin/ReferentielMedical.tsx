"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { useDonnees } from "@/components/admin/Publication";
import { usePagination } from "@/components/site/Pagination";
import {
  Bouton, BoutonLien, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Ligne, LignesAttente,
  Message, PiedPagination, Tableau,
} from "@/components/vitalis/base";
import { Champ, Liste, Onglets, Recherche, Segments } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Download, Plus, Upload, type Icone } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { creerClientNavigateur } from "@/lib/supabase/client";

/*
 * Un référentiel prescriptible : ce que les médecins trouvent en rédigeant une
 * ordonnance. Les médicaments (migration 0065) et les analyses (0068) se
 * tiennent exactement pareil ; chaque page ne décrit que ses propres champs.
 *
 * Les référentiels s'amorcent sur les listes de l'OMS. L'équipe les complète
 * une ligne à la fois, ou en masse par un fichier Excel : l'export sert de
 * modèle, et l'import se relit avant d'être appliqué. Rien ne se supprime : une
 * ligne se RETIRE (inactive), car une ordonnance passée peut la citer.
 */

export interface FicheReferentiel {
  id: string;
  actif: boolean;
  origine: "oms" | "admin";
}

type Saisie = Record<string, string>;
type Corps = Record<string, unknown>;

export interface Reglages<F extends FicheReferentiel> {
  titre: string;
  description: string;
  icone: Icone;
  table: string;
  /** Segment des routes /api/admin/<route>/export et /import. */
  route: string;
  /** « un médicament », « un acte ». */
  un: string;
  le: string;
  des: string;
  /** Ce qui est compté, au pluriel. */
  pluriel: string;
  aucun: string;
  /** Doit être stable : une fonction de module. */
  lire: () => Promise<F[]>;
  nom: (fiche: F) => string;
  complement: (fiche: F) => string;
  /** Ce sur quoi porte la recherche. */
  cherchable: (fiche: F) => string;
  inviteRecherche: string;
  /** Colonnes entre le nom et l'origine. */
  colonnes: { titre: string; valeur: (fiche: F) => ReactNode }[];
  indicateurs: (fiches: F[]) => { libelle: string; valeur: number }[];
  onglets?: { libelle: string; champ: keyof F & string; valeurs: readonly { cle: string; libelle: string }[] };
  champs: {
    cle: string;
    libelle: string;
    aide?: string;
    /** Le champ qui nomme la fiche : obligatoire, deux caractères au moins. */
    nomme?: boolean;
    large?: boolean;
    choix?: readonly { cle: string; libelle: string }[];
  }[];
  saisie: (fiche: F) => Saisie;
  corps: (saisie: Saisie) => Corps;
  doublon: string;
  journal: { ajout: string; modification: string; retrait: string; reactivation: string; cible: (corps: object) => string };
  ajoute: string;
  importer: { regles: ReactNode; creation: (ligne: Record<string, string | null>) => string };
}

const FILTRES = [
  { cle: "actifs", libelle: "Actifs" },
  { cle: "retires", libelle: "Retirés" },
  { cle: "tous", libelle: "Tous" },
] as const;

const REFUS = "la permission « Paramètres » est requise.";
const sansAccents = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const journaliser = (table: string, action: string, id: string, cible: string) =>
  creerClientNavigateur().rpc("ecrire_audit", {
    p_action: action, p_cible_type: table, p_cible_id: id, p_details: { cible },
  });

export default function ReferentielMedical<F extends FicheReferentiel>({ reglages }: { reglages: Reglages<F> }) {
  const { icone, onglets, nom } = reglages;
  const { donnees: fiches, chargement, erreur, recharger } = useDonnees<F[]>(reglages.lire, AUCUNE as F[]);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<(typeof FILTRES)[number]["cle"]>("actifs");
  const [onglet, setOnglet] = useState(onglets?.valeurs[0].cle ?? "");
  const [fenetre, setFenetre] = useState<{ genre: "fiche"; fiche: F | null } | { genre: "retrait"; fiche: F } | { genre: "import" } | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  const deLOnglet = useMemo(
    () => (onglets ? fiches.filter((f) => f[onglets.champ] === onglet) : fiches),
    [fiches, onglets, onglet]
  );
  // Le nombre entre parenthèses : les fiches actives de chaque onglet.
  const etiquettes = useMemo(
    () => (onglets?.valeurs ?? []).map((v) => ({
      cle: v.cle,
      libelle: chargement || erreur ? v.libelle : `${v.libelle} (${fiches.filter((f) => f.actif && f[onglets!.champ] === v.cle).length})`,
    })),
    [fiches, onglets, chargement, erreur]
  );
  const visibles = useMemo(() => {
    const q = sansAccents(recherche.trim());
    return deLOnglet.filter(
      (f) =>
        (filtre === "tous" || f.actif === (filtre === "actifs")) &&
        (!q || sansAccents(reglages.cherchable(f)).includes(q))
    );
  }, [deLOnglet, recherche, filtre, reglages]);
  const { tranche, setPage, ...pagination } = usePagination(visibles, 25);

  const illisible = erreur && fiches.length === 0;
  const colonnes = [{ titre: reglages.champs.find((c) => c.nomme)!.libelle }, ...reglages.colonnes, { titre: "Origine" }, { titre: "Actions", droite: true }];
  const chercher = (valeur: string) => { setRecherche(valeur); setPage(0); };
  const filtrer = (cle: typeof filtre) => { setFiltre(cle); setPage(0); };
  const fermer = () => setFenetre(null);
  const fait = (message: string) => {
    fermer();
    notifier(message);
    void recharger();
  };

  /** Rend le message d'échec, ou rien. */
  async function basculer(fiche: F) {
    // `.select` : une mise à jour bloquée par la RLS ne lève pas d'erreur, elle
    // touche zéro ligne. Sans ce constat, on annoncerait un faux succès.
    const { data, error } = await creerClientNavigateur()
      .from(reglages.table).update({ actif: !fiche.actif }).eq("id", fiche.id).select("id");
    if (error || !data?.length) return error?.message ?? `Modification refusée : ${REFUS}`;
    await journaliser(
      reglages.table, fiche.actif ? reglages.journal.retrait : reglages.journal.reactivation, fiche.id,
      reglages.journal.cible(fiche)
    );
    notifier(fiche.actif ? `${nom(fiche)} retiré. Il n’est plus proposé aux médecins.` : `${nom(fiche)} réactivé.`);
    await recharger();
  }

  async function reactiver(fiche: F) {
    setEnCours(fiche.id);
    const echec = await basculer(fiche);
    setEnCours(null);
    if (echec) notifier(echec, "erreur");
  }

  const contenu = (
    <div className="vt-pile">
      <Indicateurs serres>
        {reglages.indicateurs(deLOnglet).map((i) => (
          <Indicateur key={i.libelle} libelle={i.libelle} valeur={illisible ? null : i.valeur} chargement={chargement} />
        ))}
      </Indicateurs>

      {erreur && !illisible && (
        <Message ton="danger" annonce action={<Bouton petit onClick={() => void recharger()}>Réessayer</Bouton>}>
          La liste n’a pas pu être actualisée. Elle montre la dernière lecture réussie.
        </Message>
      )}

      <Carte corps={false}>
        <div className="vt-filtres">
          <Recherche libelle={reglages.inviteRecherche} valeur={recherche} onChange={chercher} />
          <Segments libelle="Filtrer par statut" options={FILTRES} valeur={filtre} onChange={filtrer} />
        </div>
        {illisible ? (
          <EtatErreur titre="Le référentiel n’a pas pu être lu" reessayer={() => void recharger()} />
        ) : !chargement && visibles.length === 0 ? (
          <EtatVide
            icone={icone} titre={reglages.aucun}
            action={(recherche.trim() || filtre !== "actifs") && (
              <Bouton onClick={() => { chercher(""); filtrer("actifs"); }}>Effacer les filtres</Bouton>
            )}
          />
        ) : (
          <Tableau legende={reglages.titre} colonnes={colonnes} large>
            {chargement ? <LignesAttente colonnes={colonnes.length} /> : tranche.map((f) => (
              <Ligne key={f.id}>
                <Cellule genre="principale">
                  <b className={f.actif ? undefined : "vt-retire"}>{nom(f)}</b>
                  {reglages.complement(f) && <span className="vt-attenue"> {reglages.complement(f)}</span>}
                  {!f.actif && <span className="vt-cache">, retiré</span>}
                </Cellule>
                {reglages.colonnes.map((c) => (
                  <Cellule key={c.titre} titre={c.titre}>{c.valeur(f) || "—"}</Cellule>
                ))}
                <Cellule titre="Origine">{f.origine === "oms" ? "OMS" : "Admin"}</Cellule>
                <Cellule genre="actions">
                  <Bouton niveau="tertiaire" petit aria-label={`Modifier ${nom(f)}`} onClick={() => setFenetre({ genre: "fiche", fiche: f })}>
                    Modifier
                  </Bouton>
                  <Bouton
                    niveau="tertiaire" petit enCours={enCours === f.id} aria-label={`${f.actif ? "Retirer" : "Réactiver"} ${nom(f)}`}
                    onClick={() => (f.actif ? setFenetre({ genre: "retrait", fiche: f }) : void reactiver(f))}
                  >
                    {f.actif ? "Retirer" : "Réactiver"}
                  </Bouton>
                </Cellule>
              </Ligne>
            ))}
          </Tableau>
        )}
        {!illisible && !chargement && <PiedPagination {...pagination} onPage={setPage} libelle={reglages.pluriel} />}
      </Carte>
    </div>
  );

  return (
    <AdminShell permission="parametres">
      <EnTetePage titre={reglages.titre} description={reglages.description}>
        <BoutonLien href={`/api/admin/${reglages.route}/export`} icone={Download} prefetch={false} download>Exporter (Excel)</BoutonLien>
        <Bouton icone={Upload} onClick={() => setFenetre({ genre: "import" })}>Importer</Bouton>
        <Bouton niveau="principal" icone={Plus} onClick={() => setFenetre({ genre: "fiche", fiche: null })}>Ajouter {reglages.un}</Bouton>
      </EnTetePage>

      {onglets ? (
        <>
          <Onglets
            libelle={onglets.libelle} idPanneau="panneau-referentiel" valeur={onglet}
            onglets={etiquettes} onChange={(cle) => { setOnglet(cle); setPage(0); }}
          />
          <div id="panneau-referentiel" role="tabpanel" aria-label={onglets.valeurs.find((v) => v.cle === onglet)!.libelle}>{contenu}</div>
        </>
      ) : contenu}

      {fenetre?.genre === "fiche" && (
        <EditionFiche reglages={reglages} fiche={fenetre.fiche} onglet={onglet} onFermer={fermer} onFait={fait} />
      )}
      {fenetre?.genre === "retrait" && (
        <Confirmation
          destructif titre={`Retirer ${nom(fenetre.fiche)} ?`} action={`Retirer ${reglages.le}`} onFermer={fermer}
          onConfirmer={() => basculer(fenetre.fiche)}
        >
          Il n’est plus proposé aux médecins qui rédigent une ordonnance. Les ordonnances déjà remises ne changent pas,
          et vous pourrez le réactiver.
        </Confirmation>
      )}
      {fenetre?.genre === "import" && <ImportFiches reglages={reglages} onFermer={fermer} onFait={fait} />}
    </AdminShell>
  );
}

const AUCUNE: FicheReferentiel[] = [];

/* ---- Ajout et modification ------------------------------------------------------ */

function EditionFiche<F extends FicheReferentiel>({ reglages, fiche, onglet, onFermer, onFait }: {
  reglages: Reglages<F>;
  fiche: F | null;
  onglet: string;
  onFermer: () => void;
  onFait: (message: string) => void;
}) {
  const { champs, table, journal } = reglages;
  const [depart] = useState<Saisie>(() => fiche
    ? reglages.saisie(fiche)
    : Object.fromEntries(champs.map((c) => [c.cle, c.choix ? onglet : ""])));
  const [saisie, setSaisie] = useState(depart);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const cleNom = champs.find((c) => c.nomme)!.cle;
  const incomplet = saisie[cleNom].trim().length < 2;

  async function enregistrer() {
    if (incomplet || enCours) return;
    setEnCours(true);
    setErreur(null);
    const supabase = creerClientNavigateur();
    const corps = reglages.corps(saisie);
    const { data, error } = await (fiche
      ? supabase.from(table).update(corps).eq("id", fiche.id).select("id")
      : supabase.from(table).insert({ ...corps, origine: "admin" }).select("id"));
    if (error || !data?.length) {
      setEnCours(false);
      setErreur(error?.code === "23505" ? reglages.doublon : (error?.message ?? `Enregistrement refusé : ${REFUS}`));
      return;
    }
    await journaliser(table, fiche ? journal.modification : journal.ajout, data[0].id, journal.cible(corps));
    onFait(`${corps[cleNom]} ${fiche ? "mis à jour" : reglages.ajoute}.`);
  }

  return (
    <Fenetre
      format="tiroir" titre={fiche ? `Modifier ${reglages.le}` : `Ajouter ${reglages.un}`} onFermer={onFermer} onEnvoyer={() => void enregistrer()}
      bloquee={enCours} modifiee={JSON.stringify(saisie) !== JSON.stringify(depart)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours} disabled={incomplet}>Enregistrer</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <div className="vt-grille">
          {champs.map(({ cle, libelle, aide, nomme, large, choix }) => {
            const props = { libelle, aide, value: saisie[cle], required: nomme || !!choix };
            const changer = (valeur: string) => setSaisie((s) => ({ ...s, [cle]: valeur }));
            return (
              <div key={cle} className={large ? "vt-toute-largeur" : undefined}>
                {choix ? (
                  <Liste {...props} onChange={(e) => changer(e.target.value)}>
                    {choix.map((c) => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}
                  </Liste>
                ) : (
                  <Champ {...props} onChange={(e) => changer(e.target.value)} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Fenetre>
  );
}

/* ---- Import ---------------------------------------------------------------------- */

interface Analyse {
  colonnes: string[];
  erreurs: { ligne: number; message: string }[];
  nbErreurs: number;
  creations: ({ ligne: number } & Record<string, string | null | number>)[];
  nbCreations: number;
  modifications: { id: string; ligne: number; libelle: string; champs: { champ: string; avant: string; apres: string }[] }[];
  nbModifications: number;
  inchanges: number;
}

const pluriel = (n: number, mot: string) => `${n.toLocaleString("fr-FR")} ${mot}${n > 1 ? "s" : ""}`;

function ImportFiches<F extends FicheReferentiel>({ reglages, onFermer, onFait }: {
  reglages: Reglages<F>;
  onFermer: () => void;
  onFait: (message: string) => void;
}) {
  const choix = useRef<HTMLInputElement>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [analyse, setAnalyse] = useState<Analyse | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer(mode: "analyse" | "appliquer") {
    if (!fichier || enCours) return;
    setEnCours(true);
    setErreur(null);
    const corps = new FormData();
    corps.append("fichier", fichier);
    try {
      const reponse = await fetch(`/api/admin/${reglages.route}/import?mode=${mode}`, { method: "POST", body: corps });
      const json = await reponse.json().catch(() => ({ erreur: "Réponse illisible du serveur." }));
      if (!reponse.ok) return setErreur(json.erreur ?? "Import impossible.");
      if (mode === "analyse") return setAnalyse(json as Analyse);
      onFait(
        `Import appliqué : ${pluriel(json.nbCreations, "ajout")}, ${pluriel(json.nbModifications, "modification")}` +
        (json.nbErreurs ? `, ${pluriel(json.nbErreurs, "ligne")} en erreur.` : ".")
      );
    } catch {
      setErreur(mode === "analyse"
        ? "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez."
        : "Le serveur n’a pas répondu. Relancez l’analyse pour savoir ce qui a été appliqué.");
      if (mode === "appliquer") setAnalyse(null);
    } finally {
      setEnCours(false);
    }
  }

  const aAppliquer = !!analyse && analyse.nbCreations + analyse.nbModifications > 0;

  return (
    <Fenetre
      format="large" titre={`Importer ${reglages.des}`} sousTitre="Fichier Excel (.xlsx) ou CSV" onFermer={onFermer} bloquee={enCours}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          {analyse && aAppliquer ? (
            <Bouton niveau="principal" enCours={enCours} onClick={() => void envoyer("appliquer")}>
              Appliquer : {pluriel(analyse.nbCreations, "ajout")}, {pluriel(analyse.nbModifications, "modification")}
            </Bouton>
          ) : (
            <Bouton niveau="principal" enCours={enCours} disabled={!fichier} onClick={() => void envoyer("analyse")}>Analyser le fichier</Bouton>
          )}
        </>
      }
    >
      <div className="vt-pile">
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <ul className="vt-puces">
          {reglages.importer.regles}
          <li>Rien n’est écrit avant que vous ayez relu l’analyse.</li>
        </ul>

        <div className="vt-rangee">
          <Bouton icone={Upload} disabled={enCours} onClick={() => choix.current?.click()}>
            {fichier ? "Choisir un autre fichier" : "Choisir un fichier"}
          </Bouton>
          <span className="vt-meta vt-coupe" aria-live="polite">{fichier?.name ?? "Aucun fichier choisi"}</span>
          <input
            ref={choix} type="file" accept=".xlsx,.csv" hidden
            onChange={(e) => {
              const choisi = e.target.files?.[0];
              // Vidé pour que le même fichier, corrigé, puisse être repris.
              e.target.value = "";
              if (!choisi) return;
              setFichier(choisi);
              setAnalyse(null);
              setErreur(null);
            }}
          />
        </div>

        {analyse && (
          <>
            <Indicateurs serres>
              <Indicateur libelle="Ajouts" valeur={analyse.nbCreations} />
              <Indicateur libelle="Modifications" valeur={analyse.nbModifications} />
              <Indicateur libelle="Inchangés" valeur={analyse.inchanges} />
              <Indicateur libelle="Lignes en erreur" valeur={analyse.nbErreurs} />
            </Indicateurs>
            <p className="vt-meta">Colonnes reconnues : {analyse.colonnes.join(", ")}.</p>
            {!aAppliquer && <Message annonce>Rien à appliquer : la base contient déjà ce fichier.</Message>}
            {analyse.nbErreurs > 0 && (
              <Message ton="danger" titre={`${pluriel(analyse.nbErreurs, "ligne")} en erreur, à ne pas importer`}>
                <ul className="vt-puces">
                  {analyse.erreurs.map((e) => <li key={`${e.ligne}-${e.message}`}><b>Ligne {e.ligne}</b> : {e.message}</li>)}
                </ul>
              </Message>
            )}
            {analyse.nbModifications > 0 && (
              <details className="vt-details">
                <summary>{pluriel(analyse.nbModifications, "modification")}{analyse.nbModifications > 50 && " (les 50 premières)"}</summary>
                <ul className="vt-puces">
                  {analyse.modifications.map((m) => (
                    <li key={m.id}>
                      <b>{m.libelle}</b> (ligne {m.ligne}) : {m.champs.map((c) => `${c.champ} « ${c.avant} » → « ${c.apres} »`).join(", ")}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {analyse.nbCreations > 0 && (
              <details className="vt-details">
                <summary>{pluriel(analyse.nbCreations, "ajout")}{analyse.nbCreations > 50 && " (les 50 premiers)"}</summary>
                <ul className="vt-puces">
                  {analyse.creations.map((c) => <li key={c.ligne}>{reglages.importer.creation(c as Record<string, string | null>)}</li>)}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </Fenetre>
  );
}
