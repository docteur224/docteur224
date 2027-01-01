"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFavori } from "@/lib/favoris";
import { useProfilConnecte } from "@/lib/patient";
import s from "@/components/site/BoutonFavori.module.css";

/*
 * Cœur « mettre ce médecin de côté ». Rendu sur la fiche publique, donc
 * aussi devant un visiteur non connecté : dans ce cas le clic n'échoue pas
 * en silence, il emmène vers la connexion en gardant l'adresse de retour.
 *
 * Un professionnel connecté, lui, ne le voit pas du tout. Les favoris sont
 * une table du patient (`favoris.patient_id` → `patients`) et se consultent
 * dans /patient/favoris, où sa coquille ne le laisse pas entrer : le cœur ne
 * mènerait nulle part, et le clic mourait sur une clé étrangère. Mieux vaut
 * ne rien proposer qu'un bouton sans suite.
 */
export default function BoutonFavori({
  medecinId,
  nom,
  mobile = false,
}: {
  medecinId: string;
  nom: string;
  mobile?: boolean;
}) {
  const router = useRouter();
  const { profil, chargement } = useProfilConnecte();
  const { estFavori, pret, basculer } = useFavori(medecinId);
  const [enCours, setEnCours] = useState(false);
  const [bat, setBat] = useState(false);

  async function cliquer() {
    if (enCours) return;
    const versFavori = !estFavori;
    setEnCours(true);
    // Le cœur ne bat qu'à l'ajout, et seulement chez un patient connecté
    // (un visiteur part vers la connexion : pas de battement pour rien).
    if (versFavori && profil) {
      setBat(true);
      setTimeout(() => setBat(false), 640);
    }
    const res = await basculer();
    setEnCours(false);
    if (res.erreur === "non_connecte") {
      router.push(`/connexion?retour=${encodeURIComponent(window.location.pathname)}`);
    }
  }

  /* Le profil arrive après le premier rendu ; on ne retire donc le cœur
   * qu'une fois le rôle connu, pour ne pas le faire clignoter chez le
   * patient — chez qui il doit rester. */
  if (!chargement && profil && profil.role !== "patient") return null;

  const libelle = estFavori ? `Retirer ${nom} de mes favoris` : `Ajouter ${nom} à mes favoris`;

  if (mobile) {
    return (
      <button
        type="button"
        onClick={cliquer}
        aria-pressed={estFavori}
        aria-label={libelle}
        title={libelle}
        className={`btnm gh ${bat ? s.bat : ""}`}
        style={{
          opacity: pret ? 1 : 0.5,
          color: estFavori ? "var(--red)" : undefined,
          borderColor: estFavori ? "var(--red-line)" : undefined,
        }}
      >
        <span aria-hidden className={s.coeur}>
          {estFavori ? "♥" : "♡"}
        </span>{" "}
        Favori
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={cliquer}
      aria-pressed={estFavori}
      aria-label={libelle}
      title={libelle}
      className={`flex items-center gap-1.5 rounded-[9px] border-[1.5px] px-3 py-1.5 text-[11.5px] pointer-coarse:min-h-11 font-bold transition-colors ${
        estFavori
          ? "border-red-line bg-red-soft text-red"
          : "border-line bg-white text-blue hover:bg-bg"
      } ${pret ? "" : "opacity-50"} ${bat ? s.bat : ""}`}
    >
      <span aria-hidden className={`text-[13px] leading-none ${s.coeur}`}>
        {estFavori ? "♥" : "♡"}
      </span>
      {estFavori ? "En favori" : "Favori"}
    </button>
  );
}
