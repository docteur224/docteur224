"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

/*
 * Section « Établissements en vedette » de l'accueil, web et mobile.
 *
 * Même grammaire que « Médecins en vedette » :
 *   1. Une vitrine — quelques établissements (ceux qui comptent le plus de
 *      praticiens d'abord), carrousel au doigt sur mobile, grille sur web.
 *   2. « Voir tous » ouvre un écran plein recherchable ; toucher une carte
 *      ouvre la fiche de l'établissement, /etablissement/<id>.
 *
 * La fiche établissement est désormais une VRAIE page (premium, partageable)
 * et non plus un overlay minimal : on y arrive par navigation, pas par un
 * dialogue local. « Voir les médecins » reste un raccourci direct vers la
 * recherche filtrée (/resultats?q=<nom>).
 *
 * La note n'est plus affichée : il n'existe pas d'avis d'établissement dans le
 * modèle, et la valeur jusqu'ici montrée (★ 4,5) était inventée.
 *
 * Classes préfixées `etv-` : rien de commun avec le reste des styles.
 */

export interface EtablissementVedette {
  id: string;
  nom: string;
  type: string;
  lieu: string;
  note: string;
  nbMedecins: number;
  gradient: string;
}

const normaliser = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const lienMedecins = (nom: string) => `/resultats?q=${encodeURIComponent(nom)}`;
const lienEtab = (id: string) => `/etablissement/${id}`;

/* Hors du composant : un composant déclaré pendant le rendu est recréé à
   chaque fois, et React en réinitialise l'état. */
function Logo({
  etab,
  className,
}: {
  etab: EtablissementVedette;
  className: string;
}) {
  return (
    <span className={className} aria-hidden style={{ background: etab.gradient }}>
      🏥
    </span>
  );
}

export default function EtablissementsEnVedette({
  vedettes,
  annuaire,
  variante,
}: {
  vedettes: EtablissementVedette[];
  annuaire: EtablissementVedette[];
  variante: "web" | "mobile";
}) {
  const [tousOuvert, setTousOuvert] = useState(false);
  const [requete, setRequete] = useState("");
  const [actif, setActif] = useState(0);
  const pisteRef = useRef<HTMLDivElement>(null);
  const champRef = useRef<HTMLInputElement>(null);
  const declencheurRef = useRef<HTMLButtonElement>(null);

  const ouvrable = annuaire.length > 0;

  const resultats = useMemo(() => {
    const q = normaliser(requete.trim());
    if (!q) return annuaire;
    return annuaire.filter((e) =>
      normaliser(`${e.nom} ${e.type} ${e.lieu}`).includes(q)
    );
  }, [annuaire, requete]);

  function ouvrirTous() {
    setRequete("");
    setTousOuvert(true);
  }
  function fermerTous() {
    setTousOuvert(false);
    declencheurRef.current?.focus();
  }

  // Verrou de défilement du fond + Échap, tant que l'écran plein est ouvert.
  useEffect(() => {
    if (!tousOuvert) return;
    document.body.classList.add("etv-overlay-ouvert");
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermerTous();
    };
    document.addEventListener("keydown", surTouche);
    return () => {
      document.body.classList.remove("etv-overlay-ouvert");
      document.removeEventListener("keydown", surTouche);
    };
  }, [tousOuvert]);

  // Focus la recherche à l'ouverture de « Tous ».
  useEffect(() => {
    if (!tousOuvert) return;
    const t = window.setTimeout(() => champRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, [tousOuvert]);

  // Pastilles du carrousel : indicatives, elles suivent le doigt.
  function surDefilement() {
    const piste = pisteRef.current;
    if (!piste || vedettes.length === 0) return;
    const largeur = piste.scrollWidth / vedettes.length;
    if (largeur <= 0) return;
    const index = Math.round(piste.scrollLeft / largeur);
    setActif(Math.max(0, Math.min(vedettes.length - 1, index)));
  }

  const ecranTous =
    ouvrable && tousOuvert ? (
      <div
        className="etv-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Tous les établissements"
      >
        <div className="etv-view-shell">
          <header className="etv-view-top">
            <button
              type="button"
              className="etv-view-back"
              aria-label="Retour"
              onClick={fermerTous}
            >
              ←
            </button>
            <div className="etv-view-titre">
              <h2>Tous les établissements</h2>
              <p>Recherchez une clinique, un hôpital ou un centre de santé</p>
            </div>
          </header>

          <main className="etv-view-content">
            <div className="etv-recherche">
              <label className="etv-recherchebox">
                <span aria-hidden>🔎</span>
                <input
                  ref={champRef}
                  type="search"
                  placeholder="Nom, type ou ville..."
                  autoComplete="off"
                  value={requete}
                  onChange={(e) => setRequete(e.target.value)}
                />
              </label>
            </div>

            <div className="etv-meta">
              {resultats.length}{" "}
              {resultats.length > 1 ? "établissements" : "établissement"}
            </div>

            {resultats.length === 0 ? (
              <div className="etv-vide">
                <div className="etv-vide-icone" aria-hidden>
                  🔎
                </div>
                <strong>Aucun établissement trouvé</strong>
                <span>Essayez un autre nom, type ou ville.</span>
              </div>
            ) : (
              <div className="etv-liste">
                {resultats.map((e) => (
                  <article key={e.id} className="etv-liste-card">
                    <Link href={lienEtab(e.id)} className="etv-liste-main">
                      <Logo etab={e} className="etv-liste-logo" />
                      <span className="etv-liste-info">
                        <span className="etv-liste-nom">{e.nom}</span>
                        <span className="etv-liste-type">{e.type}</span>
                        <span className="etv-liste-lieu">📍 {e.lieu}</span>
                      </span>
                    </Link>
                    <div className="etv-liste-pied">
                      <span className="etv-count">{e.nbMedecins} médecins</span>
                      <Link href={lienMedecins(e.nom)} className="etv-medecins-btn">
                        Voir les médecins <span aria-hidden>→</span>
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </main>
        </div>
      </div>
    ) : null;

  return (
    <section className={`etv-section etv-${variante}`}>
      <div className="etv-head">
        <div>
          <h2>Établissements en vedette</h2>
          <p>Cliniques, hôpitaux et centres de santé à découvrir.</p>
        </div>
        {ouvrable && (
          <button
            type="button"
            ref={declencheurRef}
            className="etv-see-all"
            onClick={ouvrirTous}
          >
            Voir tous{" "}
            <span className="fl" aria-hidden>
              ›
            </span>
          </button>
        )}
      </div>

      <div
        className="etv-track"
        ref={pisteRef}
        onScroll={surDefilement}
        aria-label="Établissements en vedette"
      >
        {vedettes.map((e) => (
          <article key={e.id} className="etv-card">
            <Link
              href={lienEtab(e.id)}
              className="etv-profil-zone"
              aria-label={`Voir ${e.nom}`}
            >
              <Logo etab={e} className="etv-logo" />
              <span className="etv-info">
                <span className="etv-nom-ligne">
                  <span className="etv-nom">{e.nom}</span>
                </span>
                <span className="etv-type">{e.type}</span>
                <span className="etv-lieu">📍 {e.lieu}</span>
              </span>
            </Link>
            <div className="etv-footer">
              <span className="etv-count">{e.nbMedecins} médecins</span>
              <Link href={lienMedecins(e.nom)} className="etv-medecins-btn">
                Voir les médecins <span aria-hidden>→</span>
              </Link>
            </div>
          </article>
        ))}
      </div>

      {vedettes.length > 1 && (
        <div className="etv-points" aria-hidden>
          {vedettes.map((e, i) => (
            <span key={e.id} className={i === actif ? "actif" : undefined} />
          ))}
        </div>
      )}

      {ecranTous}
    </section>
  );
}
