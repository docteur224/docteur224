"use client";

import { useCallback, useEffect, useState } from "react";
import { EtatErreur, Squelette } from "@/components/ui/Squelette";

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

/** Contenu d'un onglet : squelette, échec, ou données. */
export function Charge<T>({
  lecture,
  children,
}: {
  lecture: { donnees: T | null; erreur: string | null; recharger: () => void };
  children: (donnees: T) => React.ReactNode;
}) {
  if (lecture.donnees) return children(lecture.donnees);
  if (lecture.erreur) return <EtatErreur message={lecture.erreur} onReessayer={lecture.recharger} />;
  return (
    <div className="space-y-3">
      <Squelette className="h-[120px] rounded-2xl" />
      <Squelette className="h-[120px] rounded-2xl" />
    </div>
  );
}

export function Carte({
  titre,
  aide,
  children,
}: {
  titre?: string;
  aide?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-white p-[15px] md:p-[18px]">
      {titre && <h3 className="text-[14.5px] font-extrabold">{titre}</h3>}
      {aide && <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{aide}</p>}
      <div className={titre || aide ? "mt-3.5 space-y-3.5" : "space-y-3.5"}>{children}</div>
    </section>
  );
}

export const CHAMP =
  "w-full rounded-[9px] border border-line bg-white px-3 py-2.5 text-[13.5px] text-ink outline-none focus:border-teal";

export function Champ({
  libelle,
  aide,
  children,
}: {
  libelle: string;
  aide?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] font-bold text-ink">{libelle}</span>
      {children}
      {aide && <span className="mt-1 block text-[12px] leading-relaxed text-muted">{aide}</span>}
    </label>
  );
}

const STYLES = {
  principal: "bg-teal text-white hover:bg-teal-hover",
  neutre: "border-[1.5px] border-line bg-white text-blue hover:bg-bg",
  danger: "border-[1.5px] border-red-line bg-white text-red hover:bg-red-soft",
};

export function Bouton({
  style = "neutre",
  className = "",
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "style"> & { style?: keyof typeof STYLES }) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-[40px] rounded-[9px] px-[14px] py-2 text-[12.5px] font-bold transition-colors disabled:opacity-60 ${STYLES[style]} ${className}`}
    />
  );
}

export function Interrupteur({
  actif,
  libelle,
  disabled,
  onChange,
}: {
  actif: boolean;
  libelle: string;
  disabled?: boolean;
  onChange: (actif: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={actif}
      aria-label={libelle}
      disabled={disabled}
      onClick={() => onChange(!actif)}
      className={`relative h-[28px] w-[50px] flex-none rounded-full transition-colors disabled:opacity-60 ${actif ? "bg-green" : "bg-muted-soft"}`}
    >
      <span
        aria-hidden
        className="absolute top-[3px] h-[22px] w-[22px] rounded-full transition-[left]"
        style={{ left: actif ? 25 : 3, background: "#fff" }}
      />
    </button>
  );
}

export function Erreur({ texte }: { texte: string | null }) {
  return texte ? (
    <p role="alert" className="rounded-lg bg-red-soft px-3 py-2 text-[12.5px] font-semibold text-red">
      {texte}
    </p>
  ) : null;
}

/** Enregistrement d'une partie des réglages, avec son message de résultat. */
export function useEnregistrement() {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  const enregistrer = async (valeurs: Record<string, unknown>) => {
    setEnCours(true);
    setErreur(null);
    setFait(false);
    const r = await appeler("reglages", "PATCH", valeurs);
    setEnCours(false);
    if (r.erreur) setErreur(r.erreur);
    else setFait(true);
    return !r.erreur;
  };
  return { enCours, erreur, fait, enregistrer };
}

export function BarreEnregistrer({
  etat,
  onClick,
}: {
  etat: { enCours: boolean; erreur: string | null; fait: boolean };
  onClick: () => void;
}) {
  return (
    <div className="space-y-2">
      <Erreur texte={etat.erreur} />
      <div className="flex items-center gap-3">
        <Bouton style="principal" disabled={etat.enCours} onClick={onClick}>
          {etat.enCours ? "Enregistrement…" : "Enregistrer"}
        </Bouton>
        <span role="status" className="text-[12.5px] font-semibold text-green">
          {etat.fait ? "✓ Enregistré" : ""}
        </span>
      </div>
    </div>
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
