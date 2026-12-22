"use client";

import { useEffect, useState } from "react";
import Icone from "@/components/site/Icone";
import TexteRiche from "./TexteRiche";
import type { ArticleResume } from "./types";

export type Audience = "patient" | "pro";

const RUBRIQUES: { cle: Audience; titre: string; detail: string }[] = [
  {
    cle: "patient",
    titre: "Je suis patient",
    detail: "Compte, prise de rendez-vous, modification, annulation, avis.",
  },
  {
    cle: "pro",
    titre: "Je suis professionnel de santé",
    detail: "Inscription, agenda, secrétariat, établissement.",
  },
];

const nombre = (n: number) => `${n} article${n > 1 ? "s" : ""}`;

export default function VueArticles({
  articles,
  slug,
  onOuvrir,
  onLien,
  onQuestion,
}: {
  /** null = en cours de chargement. */
  articles: ArticleResume[] | null;
  slug: string | null;
  onOuvrir: (slug: string | null) => void;
  onLien: () => void;
  onQuestion: () => void;
}) {
  const [rubrique, setRubrique] = useState<Audience | null>(null);
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState<{ q: string; liste: ArticleResume[] } | null>(null);
  const [article, setArticle] = useState<{ slug: string; titre: string; contenu: string } | null>(null);
  const [panne, setPanne] = useState<string | null>(null);

  const terme = q.trim();
  useEffect(() => {
    if (terme.length < 2) return;
    let actif = true;
    const minuteur = setTimeout(async () => {
      const rep = await fetch(`/api/chat/articles?q=${encodeURIComponent(terme)}`).catch(() => null);
      const d = rep?.ok ? await rep.json() : { articles: [] };
      if (actif) setResultats({ q: terme, liste: d.articles });
    }, 300);
    return () => {
      actif = false;
      clearTimeout(minuteur);
    };
  }, [terme]);

  useEffect(() => {
    if (!slug) return;
    let actif = true;
    void (async () => {
      const rep = await fetch(`/api/chat/articles?slug=${encodeURIComponent(slug)}`).catch(() => null);
      const d = rep?.ok ? await rep.json() : null;
      if (!actif) return;
      if (d?.article) setArticle(d.article);
      else setPanne(slug);
    })();
    return () => {
      actif = false;
    };
  }, [slug]);

  if (slug) {
    const charge = article?.slug === slug ? article : null;
    return (
      <div className="chat-defile">
        <div className="chat-retour">
          <button type="button" onClick={() => onOuvrir(null)} aria-label="Retour aux articles">
            <Icone nom="chevron-gauche" taille={18} />
          </button>
          <b>{charge?.titre ?? "Article"}</b>
        </div>
        <div className="chat-article">
          {charge ? (
            <TexteRiche texte={charge.contenu} onLien={onLien} />
          ) : panne === slug ? (
            <p>Cet article n’a pas pu être chargé.</p>
          ) : (
            <p className="chat-vide">Chargement…</p>
          )}
        </div>
        <div className="chat-suite">
          <span>Pas la réponse que vous cherchiez ?</span>
          <button type="button" onClick={onQuestion}>
            Poser ma question
          </button>
        </div>
      </div>
    );
  }

  const de = (r: Audience) => (articles ?? []).filter((a) => a.audience === r || a.audience === "tous");
  const cherche = terme.length >= 2;
  const liste = cherche ? (resultats?.q === terme ? resultats.liste : null) : rubrique ? de(rubrique) : null;
  const choisie = RUBRIQUES.find((r) => r.cle === rubrique);

  return (
    <>
      <div className="chat-recherche">
        {!rubrique && <b>Articles fréquemment lus</b>}
        <label>
          <Icone nom="loupe" taille={18} />
          <input
            type="search"
            value={q}
            maxLength={200}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Trouver un article d’aide…"
            aria-label="Trouver un article d’aide"
          />
        </label>
      </div>
      <div className="chat-defile">
        {!cherche && choisie && (
          <div className="chat-retour">
            <button type="button" onClick={() => setRubrique(null)} aria-label="Retour aux rubriques">
              <Icone nom="chevron-gauche" taille={18} />
            </button>
            <span>
              <b>{choisie.titre}</b>
              <small>{nombre(de(choisie.cle).length)}</small>
            </span>
          </div>
        )}
        {cherche || rubrique ? (
          liste === null ? (
            <p className="chat-vide">Recherche…</p>
          ) : liste.length === 0 ? (
            <div className="chat-suite">
              <span>Aucun article trouvé.</span>
              <button type="button" onClick={onQuestion}>
                Poser ma question
              </button>
            </div>
          ) : (
            <ul className="chat-liste">
              {liste.map((a) => (
                <li key={a.slug}>
                  <button type="button" onClick={() => onOuvrir(a.slug)}>
                    <span>
                      <b>{a.titre}</b>
                      <small>{a.extrait}</small>
                    </span>
                    <Icone nom="chevron-droite" taille={18} />
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <ul className="chat-liste">
            {RUBRIQUES.map((r) => (
              <li key={r.cle}>
                <button type="button" onClick={() => setRubrique(r.cle)}>
                  <span>
                    <b>{r.titre}</b>
                    <small>{r.detail}</small>
                    {articles && <em>{nombre(de(r.cle).length)}</em>}
                  </span>
                  <Icone nom="chevron-droite" taille={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
