"use client";

import { useRef, useState } from "react";
import { usePagination } from "@/components/site/Pagination";
import { Bouton, BoutonIcone, Carte, Cellule, EtatVide, Ligne, Message, PiedPagination, Tableau } from "@/components/vitalis/base";
import { Champ, Interrupteur, Liste, Recherche, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { Menu } from "@/components/vitalis/flottants";
import { BookOpen, Ellipsis, Pencil, Plus, Trash2, Upload } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { lireArticles, type ArticleImporte } from "@/lib/chatbot/import-articles";
import { normaliser } from "@/lib/chatbot/texte";
import { appeler, Charge, useLecture } from "./communs";

interface Article {
  id: string;
  titre: string;
  audience: "patient" | "pro" | "tous";
  categorie: string;
  contenu: string;
  publie: boolean;
}
const VIDE = { titre: "", audience: "patient" as const, categorie: "", contenu: "", publie: true };
const AUDIENCES = { patient: "Patients", pro: "Professionnels", tous: "Tous" };
const COLONNES = [{ titre: "Article" }, { titre: "Catégorie" }, { titre: "Public" }, { titre: "En ligne" }, { titre: "Actions", droite: true }];

type Methode = "POST" | "PATCH" | "DELETE";
const ecrire = (methode: Methode, corps: unknown) => appeler<{ crees?: number; ignores?: number }>("articles", methode, corps);

export default function BaseConnaissances() {
  const lecture = useLecture<{ articles: Article[] }>("articles");
  const [edite, setEdite] = useState<Article | typeof VIDE | null>(null);
  const [aSupprimer, setASupprimer] = useState<Article | null>(null);
  const [importes, setImportes] = useState<ArticleImporte[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);

  const publier = async (a: Article, publie: boolean) => {
    setOccupe(true);
    const r = await ecrire("PATCH", { id: a.id, publie });
    setOccupe(false);
    if (r.erreur) return notifier(r.erreur, "erreur");
    notifier(publie ? "Article publié." : "Article dépublié.");
    lecture.recharger();
  };
  const supprimer = async (a: Article) => {
    const r = await ecrire("DELETE", { id: a.id });
    if (r.erreur) return r.erreur;
    notifier("Article supprimé.");
    lecture.recharger();
  };
  const importer = async (articles: ArticleImporte[]) => {
    setOccupe(true);
    setErreur(null);
    const r = await ecrire("POST", { articles });
    setOccupe(false);
    if (r.erreur) return setErreur(r.erreur);
    setImportes(null);
    const { crees = 0, ignores = 0 } = r.donnees ?? {};
    notifier(
      `${crees} article${crees > 1 ? "s importés" : " importé"} en brouillon` +
      (ignores ? `, ${ignores} déjà présent${ignores > 1 ? "s ignorés" : " ignoré"}.` : "."),
    );
    lecture.recharger();
  };

  const lire = async (f: File) => {
    if (f.size > 2_000_000) return setErreur("Fichier trop lourd (2 Mo au plus).");
    const { articles, erreur: e } = lireArticles(f.name, await f.text());
    setErreur(e ?? null);
    if (!e) setImportes(articles);
  };

  return (
    <div className="vt-pile">
      <Carte
        titre="Articles"
        description="L’assistant répond à partir de ces articles, et uniquement d’eux pour tout ce qui concerne le fonctionnement du site. Les articles publiés apparaissent aussi dans l’onglet « Articles » du chat."
        action={
          <div className="vt-rangee">
            <Bouton icone={Upload} onClick={() => fichier.current?.click()}>Importer un fichier</Bouton>
            <Bouton niveau="principal" icone={Plus} onClick={() => setEdite(VIDE)}>Nouvel article</Bouton>
          </div>
        }
      >
        <p className="vt-meta">
          Import : CSV avec les colonnes titre, contenu, audience, categorie, ou fichier Markdown avec un titre « # » par article.
        </p>
        <input
          ref={fichier} type="file" accept=".csv,.md,.txt" hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void lire(f);
          }}
        />
        {erreur && !importes && <div className="vt-bloc-suivant"><Message ton="danger" annonce>{erreur}</Message></div>}
      </Carte>

      <Charge lecture={lecture}>
        {({ articles }) => (
          <ListeArticles
            articles={articles} occupe={occupe} onPublier={publier}
            onModifier={setEdite} onSupprimer={setASupprimer}
          />
        )}
      </Charge>

      {edite && (
        <EditeurArticle
          initial={edite} onFermer={() => setEdite(null)}
          onEnregistre={() => {
            setEdite(null);
            notifier("Article enregistré.");
            lecture.recharger();
          }}
        />
      )}
      {aSupprimer && (
        <Confirmation
          destructif icone={Trash2} titre={`Supprimer « ${aSupprimer.titre} » ?`} action="Supprimer l’article"
          onConfirmer={() => supprimer(aSupprimer)} onFermer={() => setASupprimer(null)}
        >
          La suppression est définitive. L’assistant ne s’appuiera plus sur cet article.
        </Confirmation>
      )}
      {importes && (
        <Fenetre
          titre={`Importer ${importes.length} article${importes.length > 1 ? "s" : ""}`}
          sousTitre="Ils arrivent en brouillon : relisez-les, puis publiez-les."
          bloquee={occupe}
          onFermer={() => {
            setImportes(null);
            setErreur(null);
          }}
          pied={
            <>
              <BoutonFermer disabled={occupe} />
              <Bouton niveau="principal" icone={Upload} enCours={occupe} onClick={() => void importer(importes)}>Importer</Bouton>
            </>
          }
        >
          <div className="vt-pile">
            {erreur && <Message ton="danger" annonce>{erreur}</Message>}
            <ul className="vt-puces">
              {importes.map((a, i) => <li key={i}>{a.titre || "(sans titre)"}</li>)}
            </ul>
          </div>
        </Fenetre>
      )}
    </div>
  );
}

function ListeArticles({ articles, occupe, onPublier, onModifier, onSupprimer }: {
  articles: Article[];
  occupe: boolean;
  onPublier: (a: Article, publie: boolean) => void;
  onModifier: (a: Article) => void;
  onSupprimer: (a: Article) => void;
}) {
  const [recherche, setRecherche] = useState("");
  const terme = normaliser(recherche);
  const visibles = articles.filter((a) => normaliser(`${a.titre} ${a.categorie} ${a.contenu}`).includes(terme));
  const { tranche, setPage, ...pagination } = usePagination(visibles, 20);
  const chercher = (valeur: string) => {
    setRecherche(valeur);
    setPage(0);
  };
  return (
    <Carte corps={false}>
      <div className="vt-filtres">
        <Recherche libelle="Rechercher un article" valeur={recherche} onChange={chercher} />
      </div>
      {visibles.length === 0 ? (
        <EtatVide
          icone={BookOpen} titre={articles.length ? "Aucun article ne correspond" : "Aucun article"}
          action={terme && <Bouton onClick={() => chercher("")}>Afficher tous les articles</Bouton>}
        />
      ) : (
        <Tableau large legende="Articles de la base de connaissances" colonnes={COLONNES}>
          {tranche.map((a) => (
            <Ligne key={a.id}>
              <Cellule genre="principale"><b className="vt-fort">{a.titre}</b></Cellule>
              <Cellule titre="Catégorie">{a.categorie}</Cellule>
              <Cellule titre="Public">{AUDIENCES[a.audience]}</Cellule>
              <Cellule titre="En ligne">
                <span className="vt-rangee">
                  <Interrupteur libelle={`En ligne : ${a.titre}`} actif={a.publie} disabled={occupe} onChange={(publie) => onPublier(a, publie)} />
                  <span className="vt-meta" aria-hidden="true">{a.publie ? "Publié" : "Brouillon"}</span>
                </span>
              </Cellule>
              <Cellule genre="actions">
                <Bouton petit icone={Pencil} aria-label={`Modifier ${a.titre}`} onClick={() => onModifier(a)}>Modifier</Bouton>
                <Menu
                  libelle={`Autres actions : ${a.titre}`}
                  entrees={[{ libelle: "Supprimer", icone: Trash2, danger: true, desactive: occupe, action: () => onSupprimer(a) }]}
                  declencheur={(props) => <BoutonIcone petit libelle={`Autres actions : ${a.titre}`} icone={Ellipsis} {...props} />}
                />
              </Cellule>
            </Ligne>
          ))}
        </Tableau>
      )}
      <PiedPagination {...pagination} onPage={setPage} libelle="articles" />
    </Carte>
  );
}

function EditeurArticle({ initial, onFermer, onEnregistre }: {
  initial: Article | typeof VIDE;
  onFermer: () => void;
  onEnregistre: () => void;
}) {
  const [a, setA] = useState<Omit<Article, "id">>(initial);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const id = "id" in initial ? initial.id : null;

  const enregistrer = async () => {
    setOccupe(true);
    setErreur(null);
    const r = await ecrire(id ? "PATCH" : "POST", { id, article: a });
    setOccupe(false);
    if (r.erreur) setErreur(r.erreur);
    else onEnregistre();
  };

  return (
    <Fenetre
      format="large" titre={id ? "Modifier l’article" : "Nouvel article"} onFermer={onFermer} onEnvoyer={() => void enregistrer()}
      bloquee={occupe} modifiee={JSON.stringify(a) !== JSON.stringify(initial)}
      pied={
        <>
          <BoutonFermer disabled={occupe} />
          <Bouton type="submit" niveau="principal" enCours={occupe}>Enregistrer l’article</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Champ
          libelle="Titre" aide="Formulez-le comme la question que poserait le visiteur." maxLength={200}
          value={a.titre} onChange={(e) => setA({ ...a, titre: e.target.value })}
        />
        <div className="vt-grille">
          <Liste libelle="Public" value={a.audience} onChange={(e) => setA({ ...a, audience: e.target.value as Article["audience"] })}>
            {Object.entries(AUDIENCES).map(([cle, nom]) => <option key={cle} value={cle}>{nom}</option>)}
          </Liste>
          <Champ libelle="Catégorie" maxLength={60} placeholder="Général" value={a.categorie} onChange={(e) => setA({ ...a, categorie: e.target.value })} />
        </div>
        <ZoneTexte
          libelle="Contenu" aide="Gras : **texte**. Liste : une ligne par « - ». Lien interne : [texte](/page)." rows={10} maxLength={20000}
          value={a.contenu} onChange={(e) => setA({ ...a, contenu: e.target.value })}
        />
        <div className="vt-reglage">
          <div>
            <p className="vt-fort">En ligne</p>
            <p className="vt-meta">{a.publie ? "Publié : l’IA et les visiteurs le voient." : "Brouillon : ni l’IA ni les visiteurs ne le voient."}</p>
          </div>
          <Interrupteur libelle="En ligne" actif={a.publie} onChange={(publie) => setA({ ...a, publie })} />
        </div>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
