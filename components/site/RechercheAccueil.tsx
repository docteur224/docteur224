"use client";

import { useEffect, useState } from "react";
import ChampAutocomplete, { ChampMobile } from "@/components/site/ChampAutocomplete";
import LoadingButton from "@/components/site/LoadingButton";

/* Idées de recherche qui défilent dans le champ « Médecin ou établissement ».
   Noms de famille très répandus (génériques, ne désignent personne) et types
   d'établissements : de quoi montrer ce qu'on peut chercher. */
const EXEMPLES_RECHERCHE = [
  "Dr Barry",
  "Clinique Ambroise Paré",
  "Dr Diallo",
  "Hôpital Ignace Deen",
  "Dr Camara",
  "Polyclinique",
];

/*
 * Le formulaire reste un <form action="/resultats"> GET natif (utilisable sans
 * JavaScript). On n'intercepte pas l'envoi : on note seulement l'état « en
 * cours » pour animer le bouton pendant la vraie navigation du navigateur, et
 * on le remet à zéro au retour arrière (restauration depuis le cache bfcache).
 */
function useEnvoiRecherche() {
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const reset = () => setLoading(false);
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (loading) {
      e.preventDefault();
      return;
    }
    setLoading(true);
  };
  return { loading, onSubmit };
}

/**
 * Bandeau de recherche du hero de l'accueil (spec C.1.1) — trois filtres
 * spécialité / ville / nom, en <form action="/resultats"> GET pour rester
 * utilisable sans JavaScript.
 *
 * Mêmes champs à liste déroulante que la barre de la page de résultats
 * (ChampAutocomplete) : le patient choisit une spécialité ou une ville du
 * référentiel plutôt que de la saisir de mémoire, ce qui évite les
 * recherches vides dues à une faute de frappe ou à un libellé approximatif.
 */
export default function RechercheAccueil({
  specialites,
  villes,
  nomsMedecins,
}: {
  specialites: string[];
  villes: string[];
  nomsMedecins: string[];
}) {
  const { loading, onSubmit } = useEnvoiRecherche();
  /* 1000 px : les trois champs et le bouton respirent — « Médecin ou
     établissement » repliait son libellé sur deux lignes — sans déborder la
     colonne de contenu de la page, calée à 1200 px. */
  return (
    <form
      action="/resultats"
      onSubmit={onSubmit}
      className="relative mx-auto mt-7 flex max-w-[1000px] flex-col items-stretch gap-1 rounded-2xl bg-white p-2 text-ink shadow-[0_18px_40px_rgba(0,0,0,.22)] md:flex-row md:items-center"
    >
      <ChampAutocomplete
        nom="specialite"
        libelle="Spécialité"
        icone="🩺"
        placeholder="Ex. Cardiologie"
        valeurInitiale=""
        suggestions={specialites}
        taille="hero"
      />
      <ChampAutocomplete
        nom="ville"
        libelle="Ville"
        icone="📍"
        placeholder="Ex. Conakry"
        valeurInitiale=""
        suggestions={villes}
        taille="hero"
        className="border-t border-line md:border-l md:border-t-0"
      />
      <ChampAutocomplete
        nom="q"
        libelle="Médecin ou établissement"
        icone="🔎"
        placeholder="Ex. Dr Barry, Clinique A. Paré"
        valeurInitiale=""
        suggestions={nomsMedecins}
        aLaFrappe
        taille="hero"
        className="border-t border-line md:border-l md:border-t-0"
        exemples={EXEMPLES_RECHERCHE}
      />
      <LoadingButton
        type="submit"
        inline
        loading={loading}
        className="flex-none text-[15px]"
        style={{ padding: "15px 26px" }}
      >
        🔎 Rechercher
      </LoadingButton>
    </form>
  );
}

/** Variante mobile du hero — classes .searchbox de la maquette mobile. */
export function RechercheAccueilMobile({
  specialites,
  villes,
  nomsMedecins,
}: {
  specialites: string[];
  villes: string[];
  nomsMedecins: string[];
}) {
  const { loading, onSubmit } = useEnvoiRecherche();
  return (
    <form action="/resultats" onSubmit={onSubmit} className="searchbox">
      <ChampMobile
        nom="specialite"
        icone="🩺"
        placeholder="Spécialité (ex. Pédiatrie)"
        valeurInitiale=""
        suggestions={specialites}
      />
      <ChampMobile
        nom="ville"
        icone="📍"
        placeholder="Ville (ex. Conakry)"
        valeurInitiale=""
        suggestions={villes}
      />
      <ChampMobile
        nom="q"
        icone="🔎"
        placeholder="Médecin ou établissement"
        valeurInitiale=""
        suggestions={nomsMedecins}
        aLaFrappe
        exemples={EXEMPLES_RECHERCHE}
      />
      <LoadingButton type="submit" loading={loading}>
        🔎 Rechercher
      </LoadingButton>
    </form>
  );
}
