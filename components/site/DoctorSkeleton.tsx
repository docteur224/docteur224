import s from "./DoctorSkeleton.module.css";

/*
 * Cartes de chargement des médecins : des formes grises aux dimensions des
 * vraies cartes, traversées d'un reflet. Affichées par le fallback Suspense
 * de /resultats (loading.tsx) le temps que le serveur réponde.
 * `tall` : hauteur des cartes web (un peu plus grandes que sur mobile) pour
 * que rien ne saute au remplacement.
 */
export default function DoctorSkeleton({ count = 4, tall = false }: { count?: number; tall?: boolean }) {
  return (
    <div role="status" aria-label="Chargement des médecins">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={tall ? `${s.card} ${s.tall}` : s.card} aria-hidden="true">
          <span className={s.photo} />
          <span className={s.lines}>
            <span style={{ width: "70%" }} />
            <span style={{ width: "45%" }} />
            <span style={{ width: "30%" }} />
          </span>
        </div>
      ))}
    </div>
  );
}
