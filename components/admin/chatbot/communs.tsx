"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Attente, Bouton, Carte, EtatErreur, Message } from "@/components/vitalis/base";
import { Save } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";

/* Briques partagées par les onglets de la console « Chatbot ». */

const RACINE = "/api/admin/chatbot";

export async function appeler<T = unknown>(
  chemin: string,
  methode: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  corps?: unknown
): Promise<{ donnees?: T; erreur?: string }> {
  const rep = await fetch(`${RACINE}/${chemin}`, {
    method: methode,
    cache: "no-store",
    ...(corps instanceof FormData
      ? { body: corps }
      : corps !== undefined
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }
        : {}),
  }).catch(() => null);
  if (!rep) return { erreur: "Connexion impossible. Vérifiez votre réseau." };
  const d = await rep.json().catch(() => null);
  return rep.ok ? { donnees: d as T } : { erreur: d?.erreur ?? "L’opération a échoué. Réessayez." };
}

/** Lecture d'une route ; garde les données affichées pendant un rechargement. */
export function useLecture<T>(chemin: string) {
  const [etat, setEtat] = useState<{ chemin: string; donnees?: T; erreur?: string } | null>(null);
  const [tour, setTour] = useState(0);
  useEffect(() => {
    let actif = true;
    void (async () => {
      const r = await appeler<T>(chemin);
      if (actif) setEtat({ chemin, ...r });
    })();
    return () => {
      actif = false;
    };
  }, [chemin, tour]);
  const recharger = useCallback(() => setTour((t) => t + 1), []);
  const courant = etat?.chemin === chemin ? etat : null;
  return { donnees: courant?.donnees ?? null, erreur: courant?.erreur ?? null, recharger };
}

/** Contenu d'un onglet : attente, échec, ou données. */
export function Charge<T>({ lecture, children }: {
  lecture: { donnees: T | null; erreur: string | null; recharger: () => void };
  children: (donnees: T) => ReactNode;
}) {
  if (lecture.donnees) return children(lecture.donnees);
  if (lecture.erreur) return <Carte corps={false}><EtatErreur titre={lecture.erreur} reessayer={lecture.recharger} /></Carte>;
  return (
    <div className="vt-pile" aria-busy="true">
      <Carte><Attente hauteur={96} /></Carte>
      <Carte><Attente hauteur={96} /></Carte>
    </div>
  );
}

/** Une partie des réglages : saisie, repérage des modifications, envoi. */
export function useFormulaire<T extends object>(depart: () => T, envoyer: (v: T) => Record<string, unknown>, onEnregistre: () => void) {
  const [valeurs, setValeurs] = useState(depart);
  const [enregistre, setEnregistre] = useState(valeurs);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const r = await appeler("reglages", "PATCH", envoyer(valeurs));
    setEnCours(false);
    if (r.erreur) return setErreur(r.erreur);
    setEnregistre(valeurs);
    notifier("Réglages enregistrés.");
    onEnregistre();
  };
  return {
    valeurs, enCours, erreur, enregistrer,
    changer: (partie: Partial<T>) => setValeurs((v) => ({ ...v, ...partie })),
    modifie: JSON.stringify(valeurs) !== JSON.stringify(enregistre),
  };
}

/** Dernier enfant direct d'une `.vt-pile` : la barre suit le bas de l'écran. */
export function BarreEnregistrer({ formulaire: f, objet = "" }: {
  formulaire: { modifie: boolean; enCours: boolean; erreur: string | null; enregistrer: () => Promise<void> };
  /** Quand l'onglet a aussi d'autres boutons « Enregistrer ». */
  objet?: string;
}) {
  const etat = f.modifie ? "modifications à enregistrer" : "aucune modification";
  return (
    <>
      {f.erreur && <Message ton="danger" annonce>{f.erreur}</Message>}
      <div className={`vt-barre-enregistrer vt-barre-fixe${f.modifie ? "" : " vt-md"}`}>
        <p aria-live="polite">{objet ? `${objet} : ${etat}` : etat.charAt(0).toUpperCase() + etat.slice(1)}</p>
        <Bouton niveau="principal" icone={Save} enCours={f.enCours} disabled={!f.modifie} onClick={() => void f.enregistrer()}>
          Enregistrer
        </Bouton>
      </div>
    </>
  );
}

export interface Reglages {
  actif: boolean;
  modele: string;
  effort: "low" | "medium" | "high";
  consignes: string;
  langues: string[];
  message_accueil: string;
  temps_attente: string;
  message_hors_ligne: string;
  message_urgence: string;
  message_escalade: string;
  horaires: Record<string, { debut: string; fin: string }>;
  email_escalade: string | null;
  apparence: { titre?: string; sousTitre?: string; couleur?: string; logo?: string; position?: string };
  max_messages_visiteur_heure: number;
  max_messages_ip_heure: number;
  max_messages_jour: number;
}
export interface LectureReglages {
  reglages: Reglages;
  cleIa: boolean;
  emailParDefaut: string;
}
