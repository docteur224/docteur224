"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { creerClientNavigateur } from "@/lib/supabase/client";
import { compteConnecte } from "@/lib/patient";
import { gradientPour, initialesPour } from "@/lib/avatar-medecin";

/*
 * Section « Mes soignants » de l'accueil mobile.
 *
 * Comme la carte « Votre prochain rendez-vous », l'accueil est une page publique
 * mise en cache : cette donnée propre au patient se peuple côté client, dans une
 * ÎLE. Elle ne s'affiche QUE pour un compte de rôle `patient` connecté — un
 * visiteur anonyme, un médecin ou un assistant ne voit rien (pas de trou).
 *
 * « Déjà consulté » = un médecin avec qui le patient a au moins un rendez-vous
 * HONORÉ (il s'est réellement présenté). On lit SES propres rendez-vous honorés
 * (patient_id = lui), on en déduit les médecins distincts, du plus récemment vu
 * au plus ancien. La RLS fait le reste ; sans session la requête revient vide.
 *
 * La liste se déroule au clic sur « Afficher », en défilement infini (on révèle
 * la liste par tranches côté client : le nombre de médecins déjà vus reste
 * modeste, une seule requête suffit).
 */

const PAR_TRANCHE = 6;

interface Soignant {
  id: string;
  nom: string;
  specialite: string;
  photoUrl: string | null;
  dernierRdvISO: string;
}

interface LigneRdv {
  date: string;
  medecin_id: string;
  medecins: {
    civilite: string | null;
    photo_url: string | null;
    utilisateurs: { nom: string | null; prenom: string | null } | null;
    specialites: { nom: string | null } | null;
  } | null;
}

/** « Aujourd'hui », « Hier », « Il y a 3 mois »… à partir d'une date passée. */
function ilYa(iso: string, maintenant = new Date()): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  const jours = Math.floor((maintenant.getTime() - d.getTime()) / 86_400_000);
  if (jours <= 0) return "Aujourd’hui";
  if (jours === 1) return "Hier";
  if (jours < 7) return `Il y a ${jours} jours`;
  if (jours < 30) {
    const s = Math.floor(jours / 7);
    return `Il y a ${s} semaine${s > 1 ? "s" : ""}`;
  }
  if (jours < 365) {
    const m = Math.floor(jours / 30);
    return `Il y a ${m} mois`;
  }
  const a = Math.floor(jours / 365);
  return `Il y a ${a} an${a > 1 ? "s" : ""}`;
}

/** Avatar : photo si elle existe, sinon initiales sur le dégradé du médecin. */
function Avatar({ s, taille }: { s: Soignant; taille: number }) {
  if (s.photoUrl) {
    return (
      // Photo Cloudinary déjà redimensionnée : next/image n'apporterait rien.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={s.photoUrl}
        alt=""
        className="soignants-avatar"
        style={{ width: taille, height: taille }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="soignants-avatar soignants-avatar-initiales"
      style={{ width: taille, height: taille, background: gradientPour(s.id), fontSize: Math.round(taille / 3) }}
    >
      {initialesPour(s.nom.replace(/^(Dr|Pr)\s+/, "").split(" ")[0] ?? "", s.nom.split(" ").at(-1) ?? "")}
    </span>
  );
}

export default function MesSoignants() {
  // null = indéterminé (on ne rend rien) ; false = pas un patient connecté ;
  // true = patient connecté (on affiche la section, même sans historique).
  const [patient, setPatient] = useState<boolean | null>(null);
  const [soignants, setSoignants] = useState<Soignant[]>([]);
  const [charge, setCharge] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [visibles, setVisibles] = useState(PAR_TRANCHE);
  const sentinelle = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let actif = true;
    const supabase = creerClientNavigateur();

    async function rafraichir() {
      try {
        const compte = await compteConnecte();
        if (!actif) return;
        if (!compte || compte.role !== "patient") {
          setPatient(false);
          setSoignants([]);
          return;
        }
        setPatient(true);

        // SES rendez-vous honorés, du plus récent au plus ancien. On remonte
        // assez de lignes pour couvrir tout l'historique raisonnable d'un
        // patient ; la déduplication par médecin se fait juste après.
        const { data } = await supabase
          .from("rendez_vous")
          .select(
            "date, medecin_id, medecins ( civilite, photo_url, utilisateurs ( nom, prenom ), specialites ( nom ) )"
          )
          .eq("patient_id", compte.id)
          .eq("statut", "honore")
          .order("date", { ascending: false })
          .order("heure", { ascending: false })
          .limit(500);

        if (!actif) return;
        const vus = new Set<string>();
        const liste: Soignant[] = [];
        for (const ligne of (data ?? []) as unknown as LigneRdv[]) {
          if (!ligne.medecin_id || vus.has(ligne.medecin_id)) continue;
          vus.add(ligne.medecin_id);
          const med = ligne.medecins;
          const nom = [med?.civilite ?? "Dr", med?.utilisateurs?.prenom, med?.utilisateurs?.nom]
            .filter(Boolean)
            .join(" ");
          liste.push({
            id: ligne.medecin_id,
            nom,
            specialite: med?.specialites?.nom ?? "",
            photoUrl: med?.photo_url ?? null,
            dernierRdvISO: ligne.date,
          });
        }
        setSoignants(liste);
      } catch {
        // Session illisible ou requête refusée : on n'affiche pas la section.
        if (actif) {
          setPatient(false);
          setSoignants([]);
        }
      } finally {
        if (actif) setCharge(true);
      }
    }

    rafraichir();
    // Connexion/déconnexion sans rechargement : on réévalue la visibilité.
    const { data: abo } = supabase.auth.onAuthStateChange(() => {
      setOuvert(false);
      setVisibles(PAR_TRANCHE);
      rafraichir();
    });

    return () => {
      actif = false;
      abo.subscription.unsubscribe();
    };
  }, []);

  // Défilement infini : révéler la tranche suivante quand la sentinelle entre
  // dans le champ. Ne s'arme que la liste ouverte et tant qu'il reste à montrer.
  const observer = useCallback(
    (noeud: HTMLDivElement | null) => {
      sentinelle.current = noeud;
      if (!noeud) return;
      const io = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            setVisibles((v) => Math.min(v + PAR_TRANCHE, soignants.length));
          }
        },
        { rootMargin: "200px" }
      );
      io.observe(noeud);
      return () => io.disconnect();
    },
    [soignants.length]
  );

  // Rien tant qu'on ne sait pas, ou si ce n'est pas un patient connecté.
  if (!charge || patient !== true) return null;

  return (
    <section className="soignants" aria-label="Mes soignants">
      <h3 className="soignants-titre">Mes soignants</h3>
      <div className="soignants-sous">Historique</div>

      {!ouvert ? (
        <button
          type="button"
          className="soignants-carte"
          onClick={() => setOuvert(true)}
          aria-expanded={false}
        >
          <span className="soignants-illus" aria-hidden>
            <span className="soignants-illus-bg" />
            {soignants.length > 0 ? (
              <span className="soignants-apercu">
                <Avatar s={soignants[0]} taille={56} />
                <strong className="soignants-apercu-spec">
                  {soignants[0].specialite || "Médecin"}
                </strong>
                <span className="soignants-apercu-date">{ilYa(soignants[0].dernierRdvISO)}</span>
              </span>
            ) : (
              <span className="soignants-apercu">
                <span className="soignants-avatar soignants-avatar-vide" aria-hidden>
                  🩺
                </span>
              </span>
            )}
          </span>
          <span className="soignants-corps">
            <strong className="soignants-h">Voir votre historique</strong>
            <span className="soignants-p">
              Affichez votre historique de médecin que vous avez déjà consultés.
            </span>
            <span className="soignants-cta">Afficher</span>
          </span>
        </button>
      ) : soignants.length === 0 ? (
        <div className="soignants-vide">
          <p className="soignants-vide-txt">Vous n’avez pas encore pris de RDV avec un médecin</p>
          <Link href="/resultats" className="soignants-vide-cta">
            Prendre rendez-vous
          </Link>
        </div>
      ) : (
        <div className="soignants-liste">
          {soignants.slice(0, visibles).map((s) => (
            <Link
              key={s.id}
              href={`/medecin/${s.id}`}
              className="soignants-item"
              aria-label={`Reprendre un rendez-vous avec ${s.nom}`}
            >
              <Avatar s={s} taille={48} />
              <span className="soignants-item-texte">
                <strong className="soignants-item-nom">{s.nom}</strong>
                {s.specialite && <span className="soignants-item-spec">{s.specialite}</span>}
                <span className="soignants-item-date">{ilYa(s.dernierRdvISO)}</span>
              </span>
              <span className="soignants-item-go" aria-hidden>
                ›
              </span>
            </Link>
          ))}
          {visibles < soignants.length && <div ref={observer} className="soignants-sentinelle" aria-hidden />}
        </div>
      )}
    </section>
  );
}
