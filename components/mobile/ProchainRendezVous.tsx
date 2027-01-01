"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { creerClientNavigateur } from "@/lib/supabase/client";
import { versISO, capitaliser } from "@/lib/dates";
import NextVisitRing, { JoursRestants } from "@/components/mobile/NextVisitRing";

/*
 * Carte « Votre prochain rendez-vous » de l'accueil mobile.
 *
 * L'accueil est une page publique mise en cache (revalidate) : on ne peut pas
 * y rendre une donnée propre à l'utilisateur côté serveur sans casser ce cache
 * pour tout le monde. D'où une ÎLE CLIENTE — le squelette statique reste
 * cacheable, et cette carte se peuple après coup, seulement pour un patient
 * connecté qui a un rendez-vous à venir. Sinon elle ne rend rien (pas de trou).
 *
 * La requête est filtrée sur `patient_id = l'utilisateur` : ce sont bien SES
 * rendez-vous, pas ceux qu'un médecin verrait de ses patients. La RLS fait le
 * reste ; sans session, la requête revient vide et la carte n'apparaît pas.
 */

interface ProchainRdv {
  id: string;
  dateISO: string;
  heure: string;
  medecin: string;
  specialite: string;
}

interface LigneProchainRdv {
  id: string;
  date: string;
  heure: string;
  medecins: {
    civilite: string | null;
    utilisateurs: { nom: string | null; prenom: string | null } | null;
    specialites: { nom: string | null } | null;
  } | null;
}

/** « lundi 12 janvier · 14:00 » — calculé au navigateur (île cliente). */
function libelle(iso: string, heure: string): string {
  let jour: string;
  try {
    jour = capitaliser(
      new Intl.DateTimeFormat("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(new Date(`${iso}T00:00:00`))
    );
  } catch {
    jour = iso;
  }
  return `${jour} · ${heure.slice(0, 5)}`;
}

export default function ProchainRendezVous() {
  const [rdv, setRdv] = useState<ProchainRdv | null>(null);

  useEffect(() => {
    let actif = true;
    const supabase = creerClientNavigateur();

    // Chaque chemin se termine par un setRdv : sans cela, une déconnexion
    // laisserait la carte précédente à l'écran faute d'être effacée.
    async function rafraichir() {
      try {
        // `getSession` lit le jeton déjà en mémoire ; `getUser` interrogeait le
        // serveur d'authentification à chaque passage. La RLS reste seule juge.
        const { data: auth } = await supabase.auth.getSession();
        const utilisateur = auth.session?.user;
        if (!actif) return;
        if (!utilisateur) {
          setRdv(null); // Visiteur anonyme, ou qui vient de se déconnecter.
          return;
        }

        /*
         * « Prochain rendez-vous » = le rendez-vous À VENIR le plus proche,
         * exactement comme la barre haute (`useProchainRendezVous`) :
         *
         *   - statut « en attente » ou « confirmé » seulement — ni honoré, ni
         *     annulé, ni non honoré, ni présent (le patient est déjà arrivé) ;
         *   - dont l'heure de DÉBUT n'est pas encore passée.
         *
         * La requête précédente n'excluait que « annulé » et filtrait sur la
         * seule DATE : un rendez-vous honoré, ou simplement d'une heure déjà
         * écoulée, restait affiché jusqu'au lendemain. « À venir » se juge à
         * l'heure près, pas à la journée.
         */
        const maintenant = new Date();
        const aujourdhui = versISO(maintenant);
        const heure = `${String(maintenant.getHours()).padStart(2, "0")}:${String(
          maintenant.getMinutes()
        ).padStart(2, "0")}:00`;

        const { data } = await supabase
          .from("rendez_vous")
          .select(
            "id, date, heure, medecins!rendez_vous_medecin_id_fkey ( civilite, utilisateurs ( nom, prenom ), specialites ( nom ) )"
          )
          .eq("patient_id", utilisateur.id)
          .in("statut", ["confirme", "en_attente"])
          .or(`date.gt.${aujourdhui},and(date.eq.${aujourdhui},heure.gt.${heure})`)
          .order("date", { ascending: true })
          .order("heure", { ascending: true })
          .limit(1)
          .maybeSingle();

        if (!actif) return;
        if (!data) {
          setRdv(null);
          return;
        }
        const l = data as unknown as LigneProchainRdv;
        const med = l.medecins;
        const nom = [med?.civilite, med?.utilisateurs?.prenom, med?.utilisateurs?.nom]
          .filter(Boolean)
          .join(" ");
        setRdv({
          id: l.id,
          dateISO: l.date,
          heure: l.heure,
          medecin: nom,
          specialite: med?.specialites?.nom ?? "",
        });
      } catch {
        // Session illisible ou requête refusée : on n'affiche rien.
        if (actif) setRdv(null);
      }
    }

    rafraichir();
    // La connexion comme la déconnexion se font sans recharger la page : sans
    // cet abonnement, la carte resterait figée sur l'état du montage — c'est
    // ce que fait déjà useProfilConnecte pour l'en-tête.
    const { data: abo } = supabase.auth.onAuthStateChange(() => {
      rafraichir();
    });

    // Le rendez-vous le plus proche dépend de l'HEURE : une app laissée
    // ouverte verrait sinon son rendez-vous rester affiché bien après qu'il
    // a commencé. On réévalue au retour au premier plan — le moment où le
    // patient rouvre l'app, et où l'heure a pu passer entre-temps.
    const auRetour = () => {
      if (document.visibilityState === "visible") rafraichir();
    };
    document.addEventListener("visibilitychange", auRetour);

    return () => {
      actif = false;
      abo.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", auRetour);
    };
  }, []);

  if (!rdv) return null;

  const sousTitre = [rdv.medecin, rdv.specialite].filter(Boolean).join(" · ");
  // ISO complet (avec fuseau) pour le calcul des jours restants et de l'anneau.
  const dateComplete = `${rdv.dateISO}T${rdv.heure}+00:00`;

  return (
    <Link href={`/mes-rendez-vous/${rdv.id}`} className="prdv" aria-label="Voir votre prochain rendez-vous">
      <span className="prdv-halo" aria-hidden />
      <span className="prdv-main">
        <span className="prdv-tete">
          <span className="prdv-label">Votre prochain rendez-vous</span>
          <JoursRestants date={dateComplete} />
        </span>
        <strong className="prdv-date">{libelle(rdv.dateISO, rdv.heure)}</strong>
        {sousTitre && <span className="prdv-sub">{sousTitre}</span>}
      </span>
      <NextVisitRing date={dateComplete} />
    </Link>
  );
}
