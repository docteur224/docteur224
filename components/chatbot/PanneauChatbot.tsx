"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import Icone from "@/components/site/Icone";
import marque from "@/public/Favicon_Docteur224_Transparent.png";
import type { ArticleResume, ConfigChatbot } from "./types";
import { useConversation } from "./use-conversation";
import VueArticles from "./VueArticles";
import VueMessages from "./VueMessages";

type Vue = "accueil" | "messages" | "articles";

/** En deçà, le panneau devient une fenêtre modale. */
const TELEPHONE = "(max-width: 767px)";

/*
 * Le panneau, chargé à la première ouverture seulement. Il reste ensuite
 * monté, masqué par `hidden` : refermer n'interrompt pas une réponse en cours
 * et ne perd ni le fil ni la saisie.
 */
export default function PanneauChatbot({
  config,
  ouvert,
  onFermer,
  onNonLus,
}: {
  config: ConfigChatbot;
  ouvert: boolean;
  onFermer: () => void;
  onNonLus: (n: number) => void;
}) {
  const [vue, setVue] = useState<Vue>("accueil");
  const [slug, setSlug] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [grand, setGrand] = useState(false);
  const [articles, setArticles] = useState<ArticleResume[] | null>(null);
  const panneau = useRef<HTMLDivElement>(null);
  const boutonMenu = useRef<HTMLButtonElement>(null);

  const lit = ouvert && vue === "messages";
  const fil = useConversation(lit);
  const { nonLus, marquerVu, dernierRang } = fil;

  useEffect(() => {
    if (lit && nonLus > 0) {
      const t = setTimeout(marquerVu, 0);
      return () => clearTimeout(t);
    }
  }, [lit, nonLus, dernierRang, marquerVu]);
  useEffect(() => onNonLus(nonLus), [nonLus, onNonLus]);

  useEffect(() => {
    let actif = true;
    void (async () => {
      const rep = await fetch("/api/chat/articles").catch(() => null);
      const d = rep?.ok ? await rep.json() : { articles: [] };
      if (actif) setArticles(d.articles);
    })();
    return () => {
      actif = false;
    };
  }, []);

  // Focus à l'ouverture, Échap, et tabulation bouclée dans la fenêtre modale.
  useEffect(() => {
    if (!ouvert) return;
    const p = panneau.current;
    if (!p) return;
    p.focus();
    const surTouche = (e: KeyboardEvent) => {
      // Un bouton qui se désactive sous le doigt rend le focus à <body>.
      const ici = p.contains(document.activeElement) || document.activeElement === document.body;
      if (e.key === "Escape" && ici) {
        e.stopPropagation();
        if (menu) {
          setMenu(false);
          boutonMenu.current?.focus();
        } else onFermer();
      }
      if (e.key !== "Tab" || !window.matchMedia(TELEPHONE).matches) return;
      const cibles = [
        ...p.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input, textarea"),
      ].filter((c) => c.offsetParent !== null);
      if (!cibles.length) return;
      const bord = e.shiftKey ? cibles[0] : cibles[cibles.length - 1];
      const dehors = !p.contains(document.activeElement) || document.activeElement === p;
      if (document.activeElement === bord || (dehors && e.shiftKey)) {
        e.preventDefault();
        (e.shiftKey ? cibles[cibles.length - 1] : cibles[0]).focus();
      }
    };
    document.addEventListener("keydown", surTouche, true);
    return () => document.removeEventListener("keydown", surTouche, true);
  }, [ouvert, menu, onFermer]);

  // Fenêtre modale : la page derrière ne défile pas, et le panneau suit la
  // hauteur VISIBLE — sur iPhone le clavier ne réduit pas `100dvh` et
  // recouvrirait le champ de saisie.
  useEffect(() => {
    if (!ouvert) return;
    const requete = window.matchMedia(TELEPHONE);
    const vv = window.visualViewport;
    const racine = document.documentElement;
    const ajuster = () => {
      racine.classList.toggle("chat-modale", requete.matches);
      const p = panneau.current;
      if (!p) return;
      p.setAttribute("aria-modal", String(requete.matches));
      if (requete.matches && vv) {
        p.style.setProperty("--chat-h", `${vv.height}px`);
        p.style.setProperty("--chat-haut", `${vv.offsetTop}px`);
      } else {
        p.style.removeProperty("--chat-h");
        p.style.removeProperty("--chat-haut");
      }
    };
    ajuster();
    requete.addEventListener("change", ajuster);
    vv?.addEventListener("resize", ajuster);
    vv?.addEventListener("scroll", ajuster);
    return () => {
      racine.classList.remove("chat-modale");
      requete.removeEventListener("change", ajuster);
      vv?.removeEventListener("resize", ajuster);
      vv?.removeEventListener("scroll", ajuster);
    };
  }, [ouvert]);

  // Lien suivi depuis le chat : sur téléphone, il faut voir la page.
  const surLien = useCallback(() => {
    if (window.matchMedia(TELEPHONE).matches) onFermer();
  }, [onFermer]);

  const lireArticle = (s: string) => {
    setSlug(s);
    setVue("articles");
  };

  const { apparence } = config;
  const titre = apparence.titre || "Docteur 224";

  return (
    <div
      ref={panneau}
      id="chatbot-panneau"
      className={`chat-panneau${grand ? " grand" : ""}`}
      role="dialog"
      aria-label={`Assistant ${titre}`}
      tabIndex={-1}
      hidden={!ouvert}
    >
      <header className="chat-tete">
        <button
          type="button"
          className={`chat-rond${vue === "accueil" ? " on" : ""}`}
          onClick={() => setVue("accueil")}
          aria-label="Accueil de l’assistant"
          aria-current={vue === "accueil" ? "page" : undefined}
        >
          <Icone nom="maison" taille={20} />
        </button>
        <nav className="chat-onglets" aria-label="Rubriques de l’assistant">
          <button
            type="button"
            className={vue === "messages" ? "on" : ""}
            aria-current={vue === "messages" ? "page" : undefined}
            onClick={() => setVue("messages")}
          >
            {vue === "messages" && <Icone nom="message" taille={16} />}
            Messages
            {nonLus > 0 && !lit && <i className="chat-pastille">{nonLus}</i>}
          </button>
          <button
            type="button"
            className={vue === "articles" ? "on" : ""}
            aria-current={vue === "articles" ? "page" : undefined}
            onClick={() => {
              setSlug(null);
              setVue("articles");
            }}
          >
            {vue === "articles" && <Icone nom="livre" taille={16} />}
            Articles
          </button>
        </nav>
        <button
          ref={boutonMenu}
          type="button"
          className="chat-rond"
          aria-label="Actions rapides"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
        >
          <Icone nom="points-verticaux" taille={20} epaisseur={3} />
        </button>
        <button type="button" className="chat-rond chat-fermer" aria-label="Fermer l’assistant" onClick={onFermer}>
          <Icone nom="croix" taille={22} />
        </button>
        {menu && (
          <>
            <button type="button" className="chat-voile" aria-label="Fermer le menu" onClick={() => setMenu(false)} />
            <div className="chat-menu ui-dropdown-in">
              <small>Actions rapides</small>
              <button
                type="button"
                onClick={() => {
                  setMenu(false);
                  onFermer();
                }}
              >
                <Icone nom="croix" /> Minimiser le chat
              </button>
              <button
                type="button"
                className="chat-agrandir"
                onClick={() => {
                  setMenu(false);
                  setGrand((g) => !g);
                }}
              >
                <Icone nom={grand ? "reduire" : "agrandir"} /> {grand ? "Réduire la vue" : "Agrandir la vue"}
              </button>
              <button
                type="button"
                disabled={fil.messages.length === 0}
                onClick={() => {
                  setMenu(false);
                  fil.recommencer();
                  setVue("messages");
                }}
              >
                <Icone nom="plus" /> Nouvelle conversation
              </button>
            </div>
          </>
        )}
      </header>

      {vue === "accueil" && (
        <div className="chat-defile chat-accueil">
          <div className="chat-marque">
            {apparence.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- hôte libre, réglé par l'admin
              <img src={apparence.logo} alt="" width={52} height={52} />
            ) : (
              <Image src={marque} alt="" width={52} height={52} />
            )}
            <span>
              <b>{titre}</b>
              <small>{apparence.sousTitre || "Comment pouvons-nous vous aider\u00a0?"}</small>
            </span>
          </div>
          <h2>Obtenez de l’aide</h2>
          <button type="button" className="chat-carte" onClick={() => setVue("messages")}>
            <Icone nom="message" taille={20} />
            <b>{fil.messages.length ? "Reprendre la conversation" : "Envoyer un message"}</b>
            <Icone nom="chevron-droite" taille={18} />
          </button>
          <div className="chat-groupe">
            <button
              type="button"
              className="chat-carte"
              onClick={() => {
                setSlug(null);
                setVue("articles");
              }}
            >
              <Icone nom="livre" taille={20} />
              <b>Lire nos articles d’aide</b>
              <Icone nom="chevron-droite" taille={18} />
            </button>
            {(articles ?? []).slice(0, 3).map((a) => (
              <button key={a.slug} type="button" className="chat-raccourci" onClick={() => lireArticle(a.slug)}>
                {a.titre}
              </button>
            ))}
          </div>
        </div>
      )}
      {/* Gardée montée : changer d'onglet ne doit pas effacer la saisie. */}
      <div className="chat-vue" hidden={vue !== "messages"}>
        <VueMessages config={config} fil={fil} visible={lit} onLien={surLien} />
      </div>
      {vue === "articles" && (
        <div className="chat-vue">
          <VueArticles
            articles={articles}
            slug={slug}
            onOuvrir={setSlug}
            onLien={surLien}
            onQuestion={() => setVue("messages")}
          />
        </div>
      )}
    </div>
  );
}
