"use client";

import { useRef, useState } from "react";
import Dialogue from "@/components/site/Dialogue";
import { lireArticles, type ArticleImporte } from "@/lib/chatbot/import-articles";
import { normaliser } from "@/lib/chatbot/texte";
import { appeler, Bouton, Carte, CHAMP, Champ, Charge, Erreur, Interrupteur, useLecture } from "./communs";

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

export default function BaseConnaissances() {
  const lecture = useLecture<{ articles: Article[] }>("articles");
  const [q, setQ] = useState("");
  const [edite, setEdite] = useState<Article | typeof VIDE | null>(null);
  const [importes, setImportes] = useState<ArticleImporte[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);

  const agir = async (methode: "POST" | "PATCH" | "DELETE", corps: unknown, succes: string) => {
    setOccupe(true);
    setErreur(null);
    setMessage(null);
    const r = await appeler<{ crees?: number; ignores?: number }>("articles", methode, corps);
    setOccupe(false);
    if (r.erreur) {
      setErreur(r.erreur);
      return null;
    }
    setMessage(succes);
    lecture.recharger();
    return r.donnees ?? {};
  };

  const lire = async (f: File) => {
    setMessage(null);
    if (f.size > 2_000_000) return setErreur("Fichier trop lourd (2 Mo au plus).");
    const { articles, erreur: e } = lireArticles(f.name, await f.text());
    setErreur(e ?? null);
    if (!e) setImportes(articles);
  };

  return (
    <div className="space-y-4">
      <Carte aide="L’assistant répond à partir de ces articles, et uniquement d’eux pour tout ce qui concerne le fonctionnement du site. Les articles publiés apparaissent aussi dans l’onglet « Articles » du chat.">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un article…"
            aria-label="Rechercher un article"
            className={`${CHAMP} max-w-[320px]`}
          />
          <Bouton style="principal" onClick={() => setEdite(VIDE)}>
            Nouvel article
          </Bouton>
          <Bouton onClick={() => fichier.current?.click()}>Importer un fichier</Bouton>
          <input
            ref={fichier}
            type="file"
            accept=".csv,.md,.txt"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void lire(f);
            }}
          />
        </div>
        <p className="text-[12px] text-muted">
          Import : CSV avec les colonnes titre, contenu, audience, categorie, ou fichier Markdown avec un titre « # » par article.
        </p>
        {!edite && !importes && <Erreur texte={erreur} />}
        {message && <p role="status" className="text-[12.5px] font-semibold text-green">{message}</p>}
      </Carte>

      <Charge lecture={lecture}>
        {({ articles }) => {
          const terme = normaliser(q);
          const visibles = articles.filter((a) => normaliser(`${a.titre} ${a.categorie} ${a.contenu}`).includes(terme));
          return visibles.length === 0 ? (
            <p className="rounded-2xl border border-line bg-white px-5 py-10 text-center text-[13px] text-muted">Aucun article.</p>
          ) : (
            <ul className="overflow-hidden rounded-2xl border border-line bg-white">
              {visibles.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                  <div className="min-w-[220px] flex-1">
                    <b className="block text-[13.5px]">{a.titre}</b>
                    <small className="text-[12px] text-muted">
                      {a.categorie} · {AUDIENCES[a.audience]}
                      {a.publie ? "" : " · Brouillon"}
                    </small>
                  </div>
                  <Interrupteur
                    actif={a.publie}
                    libelle={`Publier « ${a.titre} »`}
                    disabled={occupe}
                    onChange={(publie) => void agir("PATCH", { id: a.id, publie }, publie ? "Article publié." : "Article dépublié.")}
                  />
                  <Bouton onClick={() => setEdite(a)}>Modifier</Bouton>
                  <Bouton
                    style="danger"
                    disabled={occupe}
                    onClick={() => {
                      if (window.confirm(`Supprimer définitivement « ${a.titre} » ?`)) {
                        void agir("DELETE", { id: a.id }, "Article supprimé.");
                      }
                    }}
                  >
                    Supprimer
                  </Bouton>
                </li>
              ))}
            </ul>
          );
        }}
      </Charge>

      {edite && (
        <EditeurArticle
          initial={edite}
          occupe={occupe}
          erreur={erreur}
          onFermer={() => {
            setEdite(null);
            setErreur(null);
          }}
          onEnregistrer={async (article) => {
            const id = "id" in edite ? edite.id : null;
            if (await agir(id ? "PATCH" : "POST", { id, article }, "Article enregistré.")) setEdite(null);
          }}
        />
      )}
      {importes && (
        <Dialogue
          titre={`Importer ${importes.length} article${importes.length > 1 ? "s" : ""}`}
          icone="📥"
          sousTitre="Ils arrivent en brouillon : relisez-les, puis publiez-les."
          onFermer={() => {
            setImportes(null);
            setErreur(null);
          }}
          pied={
            <Bouton
              style="principal"
              disabled={occupe}
              onClick={async () => {
                const r = await agir("POST", { articles: importes }, "");
                if (!r) return;
                setImportes(null);
                setMessage(`${r.crees} importé(s) en brouillon${r.ignores ? `, ${r.ignores} déjà présent(s) ignoré(s)` : ""}.`);
              }}
            >
              {occupe ? "Import…" : "Importer"}
            </Bouton>
          }
        >
          <div className="space-y-2 p-4">
            <Erreur texte={erreur} />
            <ul className="list-disc space-y-1 pl-5 text-[13px]">
              {importes.map((a, i) => (
                <li key={i}>{a.titre || "(sans titre)"}</li>
              ))}
            </ul>
          </div>
        </Dialogue>
      )}
    </div>
  );
}

function EditeurArticle({
  initial,
  occupe,
  erreur,
  onFermer,
  onEnregistrer,
}: {
  initial: Article | typeof VIDE;
  occupe: boolean;
  erreur: string | null;
  onFermer: () => void;
  onEnregistrer: (a: Omit<Article, "id">) => void;
}) {
  const [a, setA] = useState<Omit<Article, "id">>(initial);
  // Dialogue rattache ses écouteurs quand `onFermer` change : on le garde stable
  // pour que le focus ne quitte pas le champ à chaque frappe.
  const [fermer] = useState(() => onFermer);
  return (
    <Dialogue
      titre={"id" in initial ? "Modifier l’article" : "Nouvel article"}
      icone="📖"
      largeur="680px"
      onFermer={fermer}
      pied={
        <Bouton style="principal" disabled={occupe} onClick={() => onEnregistrer(a)}>
          {occupe ? "Enregistrement…" : "Enregistrer"}
        </Bouton>
      }
    >
      <div className="space-y-3.5 p-4">
        <Erreur texte={erreur} />
        <Champ libelle="Titre" aide="Formulez-le comme la question que poserait le visiteur.">
          <input value={a.titre} maxLength={200} onChange={(e) => setA({ ...a, titre: e.target.value })} className={CHAMP} />
        </Champ>
        <div className="grid gap-3.5 md:grid-cols-2">
          <Champ libelle="Public">
            <select
              value={a.audience}
              onChange={(e) => setA({ ...a, audience: e.target.value as Article["audience"] })}
              className={CHAMP}
            >
              {Object.entries(AUDIENCES).map(([cle, nom]) => (
                <option key={cle} value={cle}>{nom}</option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Catégorie">
            <input
              value={a.categorie}
              maxLength={60}
              placeholder="Général"
              onChange={(e) => setA({ ...a, categorie: e.target.value })}
              className={CHAMP}
            />
          </Champ>
        </div>
        <Champ libelle="Contenu" aide="Gras : **texte**. Liste : une ligne par « - ». Lien interne : [texte](/page).">
          <textarea
            rows={10}
            value={a.contenu}
            maxLength={20000}
            onChange={(e) => setA({ ...a, contenu: e.target.value })}
            className={CHAMP}
          />
        </Champ>
        <div className="flex items-center gap-3 text-[13px] font-semibold">
          <Interrupteur actif={a.publie} libelle="Publier l’article" onChange={(publie) => setA({ ...a, publie })} />
          {a.publie ? "Publié" : "Brouillon : ni l’IA ni les visiteurs ne le voient"}
        </div>
      </div>
    </Dialogue>
  );
}
