"use client";

import { useSyncExternalStore } from "react";

/*
 * Compteurs du menu de la console.
 *
 * Aucune requête n'est faite pour eux : les hooks qui lisent déjà une file
 * d'attente (lib/admin.ts) y déposent leur résultat au passage. Un compteur
 * n'apparaît donc qu'une fois sa file lue, et se met à jour quand elle est
 * relue.
 */

type File = "medecins" | "etablissements" | "signalements" | "avis" | "conseiller" | "versements";

const ROUTE: Record<File, string> = {
  medecins: "/espace-admin/validations",
  etablissements: "/espace-admin/validations",
  signalements: "/espace-admin/moderation",
  avis: "/espace-admin/moderation",
  conseiller: "/espace-admin/conseiller",
  versements: "/espace-admin/finances",
};

const VIDE: Record<string, number> = {};
let files: Partial<Record<File, number>> = {};
let parRoute = VIDE;
const ecouteurs = new Set<() => void>();

function diffuser() {
  const total: Record<string, number> = {};
  for (const [file, nombre] of Object.entries(files)) {
    const route = ROUTE[file as File];
    total[route] = (total[route] ?? 0) + nombre;
  }
  parRoute = total;
  ecouteurs.forEach((e) => e());
}

export function deposerCompteur(file: File, nombre: number) {
  if (files[file] === nombre) return;
  files = { ...files, [file]: nombre };
  diffuser();
}

/** À la déconnexion : le compte suivant ne doit rien hériter. */
export function viderCompteurs() {
  files = {};
  diffuser();
}

/** Nombre d'actions en attente, par adresse de page. */
export function useCompteursMenu(): Record<string, number> {
  return useSyncExternalStore(
    (rappel) => {
      ecouteurs.add(rappel);
      return () => ecouteurs.delete(rappel);
    },
    () => parRoute,
    () => VIDE,
  );
}
