import s from "./DoctorSkeleton.module.css";

export default function DoctorSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-label="Chargement des médecins">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={s.card} aria-hidden="true">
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
