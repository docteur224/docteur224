"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import BarreEnregistrer from "@/components/admin/BarreEnregistrer";
import { ChampImage, LignePublication, useDonnees, useImageProvisoire, Vignette } from "@/components/admin/Publication";
import EditeurTexteRiche from "@/components/site/EditeurTexteRiche";
import { usePagination } from "@/components/site/Pagination";
import { Attente, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, PiedPagination } from "@/components/vitalis/base";
import { Champ, Choix, Liste, Onglets, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { ExternalLink, FolderOpen, Newspaper, Plus } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  dateLisible, EMOJIS_CATEGORIE_SUGGERES, RESEAUX_CONNUS, RESEAUX_PROPOSES, type ArticleBlog, type CategorieBlog,
} from "@/lib/blog";
import {
  basculerDrapeauArticle, creerArticle, creerCategorie, echangerPositionsCategorie, listerArticles, listerCategories,
  listerReseaux, modifierArticle, modifierCategorie, remplacerReseaux, supprimerArticle, supprimerCategorie,
  televerserCouverture, type BrouillonArticle, type BrouillonCategorie,
} from "@/lib/blog-admin";

/*
 * Le blog : l'écran qui alimente les pages publiques /blog.
 *
 * Réservé à la permission « Paramètres » (comme les conseils santé). Les
 * écritures passent par la session de l'administrateur ; la RLS (0092) fait le
 * reste, et chaque écriture revalide les pages publiques.
 */

const ONGLETS = [
  { cle: "articles", libelle: "Articles" },
  { cle: "categories", libelle: "Catégories" },
  { cle: "reseaux", libelle: "Réseaux sociaux" },
] as const;

export default function BlogAdmin() {
  const [onglet, setOnglet] = useState<(typeof ONGLETS)[number]["cle"]>("articles");
  return (
    <AdminShell permission="parametres" refondu>
      <EnTetePage titre="Blog" description="Rédiger, illustrer et publier les articles du site.">
        <BoutonLien href="/blog" target="_blank" icone={ExternalLink}>Voir le blog</BoutonLien>
      </EnTetePage>
      <Onglets libelle="Sections du blog" onglets={ONGLETS} valeur={onglet} onChange={setOnglet} idPanneau="panneau-blog" />
      <div id="panneau-blog" role="tabpanel" aria-label={ONGLETS.find((o) => o.cle === onglet)!.libelle}>
        {onglet === "articles" ? <OngletArticles /> : onglet === "categories" ? <OngletCategories /> : <OngletReseaux />}
      </div>
    </AdminShell>
  );
}

const LignesAttente = () => [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={56} /></div>);
const PasAJour = () => <Message ton="attente" annonce>La liste n’a pas pu être actualisée. Elle montre la dernière lecture réussie.</Message>;

/* ---- Articles ---------------------------------------------------------------- */

const lireArticles = async () => {
  const [articles, categories] = await Promise.all([listerArticles(), listerCategories()]);
  return { articles, categories };
};
const SANS_ARTICLE: Awaited<ReturnType<typeof lireArticles>> = { articles: [], categories: [] };

function OngletArticles() {
  const { donnees: { articles, categories }, chargement, erreur, recharger } = useDonnees(lireArticles, SANS_ARTICLE);
  const { tranche, setPage, ...pagination } = usePagination(articles, 20);
  const [edition, setEdition] = useState<{ article: ArticleBlog | null } | null>(null);
  const illisible = erreur && articles.length === 0;
  const detail = (a: ArticleBlog) => [
    categories.find((c) => c.id === a.categorie_id)?.nom,
    dateLisible(a.publie_le),
    a.publie && `${a.vues.toLocaleString("fr-FR")} vue${a.vues > 1 ? "s" : ""}`,
  ].filter(Boolean).join(" · ");

  return (
    <div className="vt-pile">
      {erreur && !illisible && <PasAJour />}
      <Carte
        titre="Articles" corps={false}
        action={<Bouton niveau="principal" icone={Plus} disabled={chargement || illisible} onClick={() => setEdition({ article: null })}>Nouvel article</Bouton>}
      >
        {illisible ? (
          <EtatErreur titre="Les articles n’ont pas pu être lus" reessayer={recharger} />
        ) : chargement ? (
          <LignesAttente />
        ) : articles.length === 0 ? (
          <EtatVide icone={Newspaper} titre="Aucun article pour l’instant">
            Rédigez le premier : une fois publié, il paraîtra sur la page Blog.
          </EtatVide>
        ) : (
          <ul>
            {tranche.map((a) => (
              <LignePublication
                key={a.id} nom={a.titre} detail={detail(a)} publie={a.publie} vedette={a.vedette} recharger={recharger}
                vignette={<Vignette url={a.couverture_url} icone={Newspaper} />}
                onPublier={() => basculerDrapeauArticle(a, "publie", !a.publie)}
                onVedette={() => basculerDrapeauArticle(a, "vedette", !a.vedette)}
                onModifier={() => setEdition({ article: a })}
                suppression={{
                  action: () => supprimerArticle(a), titre: `Supprimer « ${a.titre} » ?`, bouton: "Supprimer l’article",
                  consequence: "L’article et sa couverture sont supprimés définitivement. Un lien déjà partagé ne mènera plus nulle part.",
                }}
              />
            ))}
          </ul>
        )}
        <PiedPagination {...pagination} onPage={setPage} libelle="articles" />
      </Carte>
      {edition && (
        <EditeurArticle
          article={edition.article} categories={categories} onFerme={() => setEdition(null)}
          onEnregistre={() => {
            setEdition(null);
            notifier("Article enregistré.");
            void recharger();
          }}
        />
      )}
    </div>
  );
}

const ARTICLE_VIDE: BrouillonArticle = {
  titre: "", extrait: "", contenu: "", categorie_id: null, tags: [], auteur: "",
  couverture_url: null, couverture_id: null, vedette: false, publie: false,
};

function EditeurArticle({ article, categories, onFerme, onEnregistre }: {
  article: ArticleBlog | null;
  categories: CategorieBlog[];
  onFerme: () => void;
  onEnregistre: () => void;
}) {
  const [depart] = useState<BrouillonArticle>(() => article
    ? {
        titre: article.titre, extrait: article.extrait, contenu: article.contenu, categorie_id: article.categorie_id,
        tags: article.tags, auteur: article.auteur ?? "", couverture_url: article.couverture_url,
        couverture_id: article.couverture_id, vedette: article.vedette, publie: article.publie,
      }
    : ARTICLE_VIDE);
  const [b, setB] = useState(depart);
  const [tagsTexte, setTagsTexte] = useState(depart.tags.join(", "));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const maj = (p: Partial<BrouillonArticle>) => setB((v) => ({ ...v, ...p }));
  const image = useImageProvisoire({
    route: "/api/admin/blog/image", courante: { url: b.couverture_url, id: b.couverture_id }, televerser: televerserCouverture,
    onChange: ({ url, id }) => maj({ couverture_url: url, couverture_id: id }), onErreur: setErreur,
  });

  async function enregistrer() {
    setErreur(null);
    setEnCours(true);
    const res = article ? await modifierArticle(article.id, b) : await creerArticle(b);
    setEnCours(false);
    if (!res.ok) return setErreur(res.erreur ?? "Enregistrement refusé.");
    image.solder();
    onEnregistre();
  }

  return (
    <Fenetre
      format="plein" titre={article ? "Modifier l’article" : "Nouvel article"} sousTitre={article?.titre}
      bloquee={enCours || image.envoi} modifiee={JSON.stringify(b) !== JSON.stringify(depart)}
      onFermer={() => {
        image.abandonner();
        onFerme();
      }}
      pied={
        <>
          <BoutonFermer disabled={enCours || image.envoi} />
          <Bouton niveau="principal" enCours={enCours} disabled={image.envoi} onClick={() => void enregistrer()}>
            {article ? "Enregistrer les modifications" : "Créer l’article"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile vt-centre vt-redaction">
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ libelle="Titre" required value={b.titre} onChange={(e) => maj({ titre: e.target.value })} placeholder="Docteur 224 lance son blog" />
        <div className="vt-grille">
          <Liste libelle="Catégorie" value={b.categorie_id ?? ""} onChange={(e) => maj({ categorie_id: e.target.value || null })} data-emoji-libre>
            <option value="">Aucune</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.emoji ? `${c.emoji} ` : ""}{c.nom}</option>)}
          </Liste>
          <Champ libelle="Auteur" value={b.auteur} onChange={(e) => maj({ auteur: e.target.value })} placeholder="L’équipe Docteur 224" />
        </div>
        <ZoneTexte
          libelle="Extrait" aide="Affiché sur la carte et en aperçu de partage." required rows={2} value={b.extrait}
          onChange={(e) => maj({ extrait: e.target.value })} placeholder="En une ou deux phrases, ce que le lecteur retiendra."
        />
        <ChampImage libelle="Image de couverture" url={b.couverture_url} image={image} large />
        <div>
          <p className="vt-legende">Contenu</p>
          <EditeurTexteRiche libelle="Contenu" invite="Rédigez l’article…" valeur={b.contenu} onChange={(contenu) => maj({ contenu })} />
        </div>
        <Champ
          libelle="Mots-clés" aide="Séparés par des virgules." value={tagsTexte} placeholder="prévention, rendez-vous, nouveauté"
          onChange={(e) => {
            setTagsTexte(e.target.value);
            maj({ tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) });
          }}
        />
        {b.tags.length > 0 && (
          <p className="vt-etiquettes" aria-label="Mots-clés retenus">
            {b.tags.map((t, i) => <span key={i} className="vt-etiquette">#{t}</span>)}
          </p>
        )}
        <div className="vt-rangee vt-rangee-aeree">
          <Choix checked={b.publie} onChange={(e) => maj({ publie: e.target.checked })}>Publié (visible du public)</Choix>
          <Choix checked={b.vedette} onChange={(e) => maj({ vedette: e.target.checked })}>À la une</Choix>
        </div>
      </div>
    </Fenetre>
  );
}

/* ---- Catégories -------------------------------------------------------------- */

function OngletCategories() {
  const { donnees: liste, chargement, erreur, recharger } = useDonnees<CategorieBlog[]>(listerCategories, []);
  const [edition, setEdition] = useState<{ categorie: CategorieBlog | null } | null>(null);
  const illisible = erreur && liste.length === 0;
  return (
    <div className="vt-pile">
      {erreur && !illisible && <PasAJour />}
      <Carte
        titre="Catégories" corps={false}
        action={<Bouton niveau="principal" icone={Plus} disabled={chargement || illisible} onClick={() => setEdition({ categorie: null })}>Nouvelle catégorie</Bouton>}
      >
        {illisible ? (
          <EtatErreur titre="Les catégories n’ont pas pu être lues" reessayer={recharger} />
        ) : chargement ? (
          <LignesAttente />
        ) : liste.length === 0 ? (
          <EtatVide icone={FolderOpen} titre="Aucune catégorie">Créez-en une pour ranger vos articles.</EtatVide>
        ) : (
          <ul>
            {liste.map((c, i) => {
              const [avant, apres] = [liste[i - 1], liste[i + 1]];
              return (
                <LignePublication
                  key={c.id} nom={c.nom} detail={c.description} vignette={<Vignette emoji={c.emoji} icone={FolderOpen} />} recharger={recharger}
                  onMonter={avant ? () => echangerPositionsCategorie(c, avant) : null}
                  onDescendre={apres ? () => echangerPositionsCategorie(c, apres) : null}
                  onModifier={() => setEdition({ categorie: c })}
                  suppression={{
                    action: () => supprimerCategorie(c), titre: `Supprimer « ${c.nom} » ?`, bouton: "Supprimer la catégorie",
                    consequence: "Ses articles ne sont pas supprimés : ils restent en ligne, sans catégorie.",
                  }}
                />
              );
            })}
          </ul>
        )}
      </Carte>
      {edition && (
        <EditeurCategorie
          categorie={edition.categorie} onFerme={() => setEdition(null)}
          onEnregistre={() => {
            setEdition(null);
            notifier("Catégorie enregistrée.");
            void recharger();
          }}
        />
      )}
    </div>
  );
}

function EditeurCategorie({ categorie, onFerme, onEnregistre }: {
  categorie: CategorieBlog | null;
  onFerme: () => void;
  onEnregistre: () => void;
}) {
  const [depart] = useState<BrouillonCategorie>(() => ({
    nom: categorie?.nom ?? "", description: categorie?.description ?? "", emoji: categorie?.emoji ?? "",
  }));
  const [b, setB] = useState(depart);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const maj = (p: Partial<BrouillonCategorie>) => setB((v) => ({ ...v, ...p }));

  async function enregistrer() {
    setErreur(null);
    setEnCours(true);
    const res = categorie ? await modifierCategorie(categorie.id, b) : await creerCategorie(b);
    setEnCours(false);
    if (!res.ok) return setErreur(res.erreur ?? "Enregistrement refusé.");
    onEnregistre();
  }

  return (
    <Fenetre
      titre={categorie ? "Modifier la catégorie" : "Nouvelle catégorie"} onFermer={onFerme} onEnvoyer={() => void enregistrer()}
      bloquee={enCours} modifiee={JSON.stringify(b) !== JSON.stringify(depart)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton type="submit" niveau="principal" enCours={enCours}>{categorie ? "Enregistrer" : "Créer la catégorie"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        <Champ libelle="Nom" required value={b.nom} onChange={(e) => maj({ nom: e.target.value })} placeholder="Actualités" />
        <Champ libelle="Emoji" maxLength={4} value={b.emoji} onChange={(e) => maj({ emoji: e.target.value })} data-emoji-libre />
        <div className="vt-emojis" role="group" aria-label="Emojis suggérés" data-emoji-libre>
          {EMOJIS_CATEGORIE_SUGGERES.map((e) => (
            <button key={e} type="button" aria-label={`Choisir ${e}`} aria-pressed={e === b.emoji} onClick={() => maj({ emoji: e })}>{e}</button>
          ))}
        </div>
        <ZoneTexte
          libelle="Description" aide="Courte, affichée en tête d’archive." rows={2} value={b.description}
          onChange={(e) => maj({ description: e.target.value })} placeholder="Les nouveautés de la plateforme Docteur 224."
        />
      </div>
    </Fenetre>
  );
}

/* ---- Réseaux sociaux ----------------------------------------------------------- */

const lireReseaux = async () => Object.fromEntries((await listerReseaux()).map((r) => [r.reseau, r.url])) as Record<string, string>;
const SANS_RESEAU: Record<string, string> = {};

function OngletReseaux() {
  const { donnees, chargement, erreur, recharger } = useDonnees(lireReseaux, SANS_RESEAU);
  // L'enregistrement remplace TOUS les liens : sans lecture réussie, un
  // formulaire vide les effacerait.
  if (erreur) return <Carte corps={false}><EtatErreur titre="Les liens n’ont pas pu être lus" reessayer={recharger} /></Carte>;
  if (chargement) return <Carte titre="Suivez-nous"><Attente hauteur={240} /></Carte>;
  return <FormulaireReseaux depart={donnees} />;
}

function FormulaireReseaux({ depart }: { depart: Record<string, string> }) {
  const [enregistres, setEnregistres] = useState(depart);
  const [valeurs, setValeurs] = useState(depart);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  async function enregistrer() {
    setErreur(null);
    setEnCours(true);
    const res = await remplacerReseaux(RESEAUX_PROPOSES.map((r) => ({ reseau: r, url: valeurs[r] ?? "" })));
    setEnCours(false);
    if (!res.ok) return setErreur(res.erreur ?? "Enregistrement refusé.");
    setEnregistres(valeurs);
    notifier("Liens enregistrés.");
  }

  return (
    <div className="vt-pile">
      <Carte titre="Suivez-nous" description="Les liens affichés dans la barre latérale du blog. Laissez vide pour masquer un réseau.">
        <div className="vt-grille vt-grille-large">
          {RESEAUX_PROPOSES.map((r) => {
            const connu = RESEAUX_CONNUS[r];
            return (
              <div key={r} className="vt-reseau">
                <span aria-hidden="true" style={{ background: connu?.couleur }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d={connu?.chemin} /></svg>
                </span>
                <Champ
                  libelle={connu?.libelle ?? r} type="url" inputMode="url" placeholder="https://…" value={valeurs[r] ?? ""}
                  onChange={(e) => setValeurs((v) => ({ ...v, [r]: e.target.value }))}
                />
              </div>
            );
          })}
        </div>
      </Carte>
      <BarreEnregistrer
        formulaire={{ modifie: RESEAUX_PROPOSES.some((r) => (valeurs[r] ?? "") !== (enregistres[r] ?? "")), enCours, erreur, enregistrer }}
      />
    </div>
  );
}
