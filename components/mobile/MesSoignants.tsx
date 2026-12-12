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
 * La liste se déroule au clic sur « Afficher » : d'abord les 4 plus récents,
 * puis « Voir tous » révèle le reste, plafonné aux 10 derniers médecins
 * consultés (une seule requête suffit, on ne garde que ces 10).
 */

/** Nombre de médecins montrés au premier dépliage (mobile). */
const APERCU = 4;
/** Plafond : on ne retient que les 10 médecins les plus récemment consultés. */
const MAX = 10;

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

/** Deux initiales à partir du nom affiché (« Dr Awa Baldé » → « AB »). */
function initialesDe(nom: string): string {
  const mots = nom.replace(/^(Dr|Pr)\s+/, "").split(" ").filter(Boolean);
  return initialesPour(mots[0] ?? "", mots.at(-1) ?? "");
}

/**
 * Avatar : photo si elle existe, sinon initiales sur le dégradé du médecin.
 * La classe (`soignants-avatar` ronde / `soignants-web-avatar` carrée) porte
 * seulement la forme ; le reste (taille, dégradé, centrage) est en ligne pour
 * ne dépendre d'aucune règle CSS propre à un thème ou à un média.
 */
function Avatar({ s, taille, className = "soignants-avatar" }: { s: Soignant; taille: number; className?: string }) {
  if (s.photoUrl) {
    return (
      // Photo Cloudinary déjà redimensionnée : next/image n'apporterait rien.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={s.photoUrl}
        alt=""
        className={className}
        style={{ width: taille, height: taille, objectFit: "cover" }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={className}
      style={{
        width: taille,
        height: taille,
        background: gradientPour(s.id),
        fontSize: Math.round(taille / 3),
        display: "grid",
        placeItems: "center",
        color: "#fff",
        fontWeight: 800,
      }}
    >
      {initialesDe(s.nom)}
    </span>
  );
}

export default function MesSoignants({ variante = "mobile" }: { variante?: "mobile" | "web" | "carte" }) {
  // null = indéterminé (on ne rend rien) ; false = pas un patient connecté ;
  // true = patient connecté (on affiche la section, même sans historique).
  const [patient, setPatient] = useState<boolean | null>(null);
  const [soignants, setSoignants] = useState<Soignant[]>([]);
  const [charge, setCharge] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [toutAffiche, setToutAffiche] = useState(false);

  // Carrousel web : position dans la piste pour (dés)activer les flèches.
  const pisteRef = useRef<HTMLDivElement | null>(null);
  const [peutGauche, setPeutGauche] = useState(false);
  const [peutDroite, setPeutDroite] = useState(false);

  const majFleches = useCallback(() => {
    const el = pisteRef.current;
    if (!el) {
      setPeutGauche(false);
      setPeutDroite(false);
      return;
    }
    setPeutGauche(el.scrollLeft > 4);
    setPeutDroite(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  const faireDefiler = useCallback((sens: 1 | -1) => {
    const el = pisteRef.current;
    if (!el) return;
    el.scrollBy({ left: sens * Math.max(el.clientWidth * 0.8, 300), behavior: "smooth" });
  }, []);

  // La piste n'existe qu'une fois chargée, côté web, avec des cartes. On
  // réévalue l'état des flèches à l'apparition et au redimensionnement.
  useEffect(() => {
    if (variante !== "web") return;
    majFleches();
    const surResize = () => majFleches();
    window.addEventListener("resize", surResize);
    return () => window.removeEventListener("resize", surResize);
  }, [variante, soignants, charge, patient, majFleches]);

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
        // assez de lignes pour isoler les 10 médecins distincts les plus
        // récents ; la déduplication par médecin se fait juste après.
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
          if (liste.length >= MAX) break; // on ne garde que les 10 plus récents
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
      setToutAffiche(false);
      rafraichir();
    });

    return () => {
      actif = false;
      abo.subscription.unsubscribe();
    };
  }, []);

  // Rien tant qu'on ne sait pas, ou si ce n'est pas un patient connecté.
  if (!charge || patient !== true) return null;

  // ===== Variante « carte » : liste verticale dans une carte (dashboard web) =====
  // Même donnée que les autres variantes, présentée comme les autres blocs du
  // tableau de bord : une carte blanche, un titre, puis la liste des médecins
  // consultés (plafonnée à 10), chacun cliquable vers sa fiche.
  if (variante === "carte") {
    return (
      <div className="rounded-2xl border border-line bg-white p-5">
        <h3 className="mb-[14px] text-[15px] font-extrabold">Mes soignants</h3>
        {soignants.length === 0 ? (
          <div className="py-2 text-center">
            <p className="mb-3 text-[13px] text-muted">
              Vous n’avez pas encore pris de RDV avec un médecin
            </p>
            <Link
              href="/resultats"
              className="inline-block rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover"
            >
              Prendre rendez-vous
            </Link>
          </div>
        ) : (
          <div className="flex flex-col">
            {soignants.map((s) => (
              <Link
                key={s.id}
                href={`/medecin/${s.id}`}
                className="-mx-2 flex items-center gap-3 rounded-lg border-b border-line px-2 py-3 transition-colors last:border-b-0 hover:bg-bg"
                aria-label={`Reprendre un rendez-vous avec ${s.nom}`}
              >
                <Avatar s={s} taille={44} />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-[14px] font-bold">{s.nom}</strong>
                  {s.specialite && (
                    <span className="block truncate text-[12px] text-muted">{s.specialite}</span>
                  )}
                </span>
                <span className="whitespace-nowrap text-[12px] text-muted">
                  {ilYa(s.dernierRdvISO)}
                </span>
                <span className="text-lg text-muted-soft" aria-hidden>
                  ›
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ===== Version web : carrousel horizontal (peek + flèches) =====
  // La section porte sa propre largeur et ses marges pour ne rien laisser
  // (pas de bloc vide) quand l'île ne rend rien côté serveur. Le défilement
  // révèle tous les médecins (plafonnés à 10) : pas de bouton « Voir tous ».
  if (variante === "web") {
    return (
      <section className="py-[46px]" aria-label="Mes soignants">
        <div className="mx-auto max-w-[1200px] px-[30px]">
          <div className="soignants-web-head">
            <div>
              <h2>Mes soignants</h2>
              <p className="soignants-web-sous">Historique</p>
            </div>
            {(peutGauche || peutDroite) && (
              <div className="soignants-web-fleches">
                <button
                  type="button"
                  className="soignants-web-fleche"
                  onClick={() => faireDefiler(-1)}
                  disabled={!peutGauche}
                  aria-label="Médecins précédents"
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="soignants-web-fleche"
                  onClick={() => faireDefiler(1)}
                  disabled={!peutDroite}
                  aria-label="Médecins suivants"
                >
                  ›
                </button>
              </div>
            )}
          </div>

          {soignants.length === 0 ? (
            <div className="soignants-web-vide">
              <p className="soignants-vide-txt">
                Vous n’avez pas encore pris de RDV avec un médecin
              </p>
              <Link href="/resultats" className="soignants-vide-cta">
                Prendre rendez-vous
              </Link>
            </div>
          ) : (
            <div
              className="soignants-track"
              ref={pisteRef}
              onScroll={majFleches}
              aria-label="Mes soignants"
            >
              {soignants.map((s) => (
                <Link
                  key={s.id}
                  href={`/medecin/${s.id}`}
                  className="soignants-web-card soignants-track-card"
                  aria-label={`Reprendre un rendez-vous avec ${s.nom}`}
                >
                  <Avatar s={s} taille={52} className="soignants-web-avatar" />
                  <span className="soignants-web-infos">
                    <strong className="soignants-web-nom">{s.nom}</strong>
                    {s.specialite && <span className="soignants-web-spec">{s.specialite}</span>}
                    <span className="soignants-web-date">{ilYa(s.dernierRdvISO)}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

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
          {/* Illustration décorative (statique) — pas la photo d'un vrai
              médecin : le visuel invite à dérouler l'historique. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/illustrations/mes-soignants.jpg" alt="" className="soignants-illus-img" aria-hidden />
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
          {soignants.slice(0, toutAffiche ? soignants.length : APERCU).map((s) => (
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
          {!toutAffiche && soignants.length > APERCU && (
            <button
              type="button"
              className="soignants-voir-tous"
              onClick={() => setToutAffiche(true)}
            >
              Voir tous{" "}
              <span className="fl" aria-hidden>
                ›
              </span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
