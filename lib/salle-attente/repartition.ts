/*
 * Chez qui confier un patient, et ce que cela change pour lui. Pur TypeScript,
 * testé par scripts/tests/salle-attente-repartition.test.mjs.
 *
 * L'écran propose, la base décide : elle revérifie chaque créneau au moment
 * d'enregistrer, et refuse toute la répartition si un seul a été pris entre-temps.
 */
import { heureDe, type PatientSalle } from "./regles.ts";

export interface Destination {
  id: string;
  nom: string;
  cabinet: number | null;
  absent: boolean;
  en_attente: number;
  /** Heures libres ce jour-là, passées comprises. `null` : inconnues, hors connexion. */
  libres: string[] | null;
}

export type Effet =
  /** Son heure est libre chez le nouveau médecin. */
  | { genre: "garde"; heure: string }
  /** Présent, heure prise : il passe juste après, sans prendre le créneau. */
  | { genre: "apres"; heure: string }
  /** Présent, sans rendez-vous : il rejoint la file. */
  | { genre: "file" }
  /** Pas encore arrivé, heure prise : créneau libre proposé. */
  | { genre: "nouvelle"; heure: string }
  /** Pas encore arrivé, et plus aucun créneau. */
  | { genre: "impossible" };

type Venu = Pick<PatientSalle, "statut" | "heure" | "sans_rendez_vous">;

/** Les créneaux encore à venir, dans l'ordre. */
export const aVenir = (libres: string[] | null, maintenant: number): string[] => (libres ?? []).filter((h) => h > heureDe(maintenant));

export function effetTransfert(p: Venu, libres: string[] | null, maintenant: number): Effet {
  if (p.statut === "present") {
    if (p.sans_rendez_vous) return { genre: "file" };
    return { genre: libres?.includes(p.heure) ? "garde" : "apres", heure: p.heure };
  }
  if (libres?.includes(p.heure)) return { genre: "garde", heure: p.heure };
  // Jamais plus tôt que prévu : il n'est pas là, et ne le saurait pas à temps.
  const heure = aVenir(libres, maintenant).find((h) => h > p.heure);
  return heure ? { genre: "nouvelle", heure } : { genre: "impossible" };
}

export interface Ligne {
  patient: PatientSalle;
  /** `null` : il reste chez son médecin, à traiter plus tard. */
  vers: string | null;
  effet: Effet | null;
}

const RANG: Record<Effet["genre"], number> = { garde: 0, file: 0, apres: 1, nouvelle: 2, impossible: 3 };

/**
 * Répartit les patients d'un médecin absent, par heure de rendez-vous. `choix`
 * fixe la destination d'un patient ; les autres vont là où leur heure est libre,
 * puis chez celui qui attend le moins de monde. Un créneau n'est donné qu'une fois.
 */
export function repartir(
  patients: PatientSalle[], destinations: Destination[], maintenant: number, choix: Record<string, string | null> = {}, retour?: string | null,
): Ligne[] {
  const places = new Map(destinations.filter((d) => !d.absent).map((d) => [d.id, { ...d, libres: d.libres && [...d.libres] }]));
  const permises = (p: PatientSalle) => [...places.values()].filter((d) => choix[p.id] === undefined || d.id === choix[p.id]);
  const parHeure = [...patients].sort((a, b) => a.heure.localeCompare(b.heure) || a.id.localeCompare(b.id));
  // D'abord ceux qui peuvent garder leur heure : personne ne la leur prend.
  const gardent = new Set(parHeure.filter((p) => permises(p).some((d) => effetTransfert(p, d.libres, maintenant).genre === "garde")));
  const placer = (patient: PatientSalle): Ligne => {
    const essais = permises(patient).map((d) => ({ d, effet: effetTransfert(patient, d.libres, maintenant) }))
      .sort((a, b) => RANG[a.effet.genre] - RANG[b.effet.genre]
        || ("heure" in a.effet && "heure" in b.effet ? a.effet.heure.localeCompare(b.effet.heure) : 0)
        || a.d.en_attente - b.d.en_attente || a.d.nom.localeCompare(b.d.nom));
    const meilleur = essais[0];
    // Son médecin sera revenu à cette heure-là : rien à changer.
    const attend = choix[patient.id] === undefined && patient.statut !== "present" && !!retour && patient.heure >= retour;
    if (!meilleur || attend) return { patient, vers: null, effet: null };
    const { d, effet } = meilleur;
    // Choisi à la main sans créneau possible : le dire. Sinon, il reste à traiter.
    if (effet.genre === "impossible") return { patient, vers: null, effet: choix[patient.id] ? effet : null };
    if ("heure" in effet && effet.genre !== "apres" && d.libres) d.libres = d.libres.filter((h) => h !== effet.heure);
    d.en_attente++;
    return { patient, vers: d.id, effet };
  };
  const lignes = new Map([...gardent, ...parHeure.filter((p) => !gardent.has(p))].map((p) => [p, placer(p)]));
  return parHeure.map((p) => lignes.get(p)!);
}

/** Ce que la base attend. L'heure n'est donnée que si elle change. */
export const pourLaBase = (lignes: Ligne[]) => lignes.filter((l) => l.vers).map((l) => ({
  rdv: l.patient.id, vers: l.vers, ...(l.effet?.genre === "nouvelle" && { heure: l.effet.heure }),
}));
