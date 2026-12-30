"use client";

import { delai } from "@/lib/medicaments";
import { creerClientNavigateur } from "@/lib/supabase/client";
import { classerActes, normaliserRecherche, type ActeRef, type DomaineActe } from "@/lib/prescription-actes";

/*
 * Référentiel des actes prescriptibles (migration 0068) : ce que le médecin
 * trouve en rédigeant une ordonnance de biologie ou d'imagerie.
 *
 * Lecture sous la RLS — tout compte connecté y a accès, il n'y a pas de
 * filtre à poser ici. Les modèles d'ordonnance, eux, vivent dans
 * `lib/modeles-ordonnance.ts`, commun aux trois domaines.
 */

interface LigneActeRef {
  id: string;
  domaine: DomaineActe;
  libelle: string;
  categorie: string | null;
  /** Libellé + code + synonymes, normalisé par la base. Sert au classement. */
  recherche: string | null;
}

/*
 * Ramenés avant classement, puis réduits à `PROPOSES`.
 *
 * Il FAUT ramener plus que ce qu'on affiche : trier côté base par libellé
 * puis couper à 12 écarterait le meilleur résultat avant même de l'avoir
 * jugé. Le référentiel tient en quelques centaines de lignes, la requête
 * reste immédiate.
 */
const RAMENES = 60;
const PROPOSES = 12;

/**
 * Actes actifs du domaine dont le libellé, le code ou l'un des synonymes
 * contient la saisie.
 *
 * DEUX caractères suffisent, là où la base de médicaments en demande trois :
 * les analyses s'appellent « VS », « TP », « LH », « CRP ». Attendre le
 * troisième caractère les rendrait introuvables.
 *
 * La recherche porte sur la colonne `recherche`, que la base tient à jour
 * (libellé + code + synonymes, sans accents ni casse) : c'est ce qui permet
 * de trouver « NFS (hémogramme) » en tapant « hemogramme ».
 *
 * `erreur` : la base n'a pas répondu, ce qui ne dit rien de l'acte.
 */
export async function rechercherActes(
  domaine: DomaineActe,
  saisie: string
): Promise<{ items: ActeRef[]; erreur: boolean }> {
  const q = normaliserRecherche(saisie);
  if (q.length < 2) return { items: [], erreur: false };
  // Les caractères spéciaux du filtre PostgREST (virgule, parenthèses)
  // casseraient la requête : on les retire de la saisie.
  const propre = q.replace(/[,()%*]/g, " ").trim();
  if (propre.length < 2) return { items: [], erreur: false };
  const { data, error } = await creerClientNavigateur()
    .from("actes_prescriptibles")
    .select("id, domaine, libelle, categorie, recherche")
    .eq("domaine", domaine)
    .eq("actif", true)
    .ilike("recherche", `%${propre}%`)
    .order("libelle")
    .limit(RAMENES)
    .abortSignal(delai());
  const items = classerActes((data ?? []) as LigneActeRef[], propre)
    .slice(0, PROPOSES)
    .map((a) => ({ id: a.id, domaine: a.domaine, libelle: a.libelle, categorie: a.categorie }));
  return { items, erreur: !!error };
}
