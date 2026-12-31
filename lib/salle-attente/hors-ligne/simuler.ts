/*
 * Salle d'attente hors connexion : ce que l'écran montre avant que la base ait
 * reçu les gestes. Pur TypeScript.
 *
 * C'est une copie du cas « hors ligne » de `salle_agir` (migration 0114), sans
 * ce que seul le serveur peut savoir (gestes d'un autre appareil). La base reste
 * juge au retour du réseau. scripts/base-locale/hors-ligne.test.mjs vérifie que
 * les deux donnent le même résultat.
 */
import { T } from "../textes.ts";
import type { Journee, OrdreFile, PatientSalle, StatutSalle } from "@/lib/salle-attente/regles";

/** Un geste gardé sur l'appareil jusqu'à la réponse de la base. */
export interface ActionLocale {
  /** Rang d'enregistrement, donné par l'appareil : l'ordre des clics. */
  ordre?: number;
  /** Identifiant du geste : renvoyé deux fois, il ne compte qu'une fois. */
  action: string;
  compte: string;
  fonction: string;
  args: Record<string, unknown>;
  /** Pour en parler à l'écran s'il est refusé. */
  nom: string;
  /** Heure réelle du clic, à l'heure du serveur. */
  clic: string;
  /** Faux : premier envoi en cours, la réponse n'est pas encore connue. */
  attente: boolean;
  /** Tentatives d'envoi. À zéro, la base n'a jamais pu le voir. */
  essais: number;
  /** La base l'a refusé : gardé jusqu'à ce que l'assistante en ait pris note. */
  refus?: string;
}

const RANG: Partial<Record<StatutSalle, number>> = { en_attente: 0, confirme: 0, present: 1, appele: 2, en_consultation: 3, honore: 4 };
const rang = (s: StatutSalle) => RANG[s] ?? 9;

export interface Simulation {
  journee: Journee;
  /** Patient dont l'appel est remplacé, ou dont la consultation se termine. */
  remplace?: string;
  termine?: string;
  /** Le geste serait refusé par la base : autant le dire tout de suite. */
  refus?: string;
}

/** Hors connexion, les créneaux du confrère ne sont pas connus : le patient passe après, sans en prendre un. */
const transfere = (p: PatientSalle, vers: string): PatientSalle => {
  const origine = p.medecin_origine_id ?? p.medecin_id;
  return { ...p, medecin_id: vers, medecin_origine_id: origine === vers ? null : origine, occupe_creneau: false, position_manuelle: null, renvoye_fin_a: null };
};

export function simuler(j: Journee, a: Pick<ActionLocale, "fonction" | "args" | "clic">): Simulation {
  const { fonction, args, clic } = a;
  if (fonction === "regler_medecin_salle") {
    return { journee: { ...j, medecins: j.medecins.map((m) => (m.id === args.p_medecin ? { ...m, ordre: args.p_ordre as OrdreFile } : m)) } };
  }
  // Clore un patient d'un jour passé : il quitte le rappel.
  if (fonction === "salle_finir" && j.fin?.veille.some((p) => p.id === args.p_rdv)) {
    return { journee: { ...j, fin: { ...j.fin, veille: j.fin.veille.filter((p) => p.id !== args.p_rdv) } } };
  }
  // Un geste de la veille, encore à envoyer, ne touche pas la liste du jour.
  if (clic.slice(0, 10) !== j.date) return { journee: j };
  const medecin = (champs: Partial<Journee["medecins"][number]>) =>
    j.medecins.map((m) => (m.id === args.p_medecin ? { ...m, ...champs } : m));
  switch (fonction) {
    case "salle_deplacer":
      return { journee: j, refus: T.organiser.decalerCoupe };
    case "salle_declarer_retour":
      return { journee: { ...j, medecins: medecin({ absent: false, absence_salle: false, retour: null }) } };
    case "salle_signaler_coupure": {
      if (!j.fin) return { journee: j };
      const autres = j.fin.signalees.filter((s) => s !== args.p_salle);
      return { journee: { ...j, fin: { ...j.fin, signalees: args.p_coupure ? [...autres, args.p_salle as string] : autres } } };
    }
    case "salle_retablir_ordre":
      return { journee: { ...j, rdvs: j.rdvs.map((p) => (p.medecin_id === args.p_medecin && p.position_manuelle !== null ? { ...p, position_manuelle: null } : p)) } };
    case "salle_declarer_absent": {
      // Seuls les présents changent de médecin ; les autres attendent le retour du réseau.
      const vers = new Map((args.p_repartition as { rdv: string; vers?: string }[]).map((x) => [x.rdv, x.vers]));
      return { journee: { ...j,
        medecins: medecin({ absent: true, absence_salle: true, retour: (args.p_retour as string) ?? null }),
        rdvs: j.rdvs.map((p) => {
          const chez = vers.get(p.id);
          return chez && p.medecin_id === args.p_medecin && p.statut === "present" ? transfere(p, chez) : p;
        }),
      } };
    }
  }
  const id = args.p_rdv as string;
  if (fonction === "salle_sans_rendez_vous") {
    if (j.rdvs.some((p) => p.id === id)) return { journee: j };
    return { journee: { ...j, rdvs: [...j.rdvs, {
      id, medecin_id: args.p_medecin as string, date: j.date, heure: clic.slice(11, 16), statut: "present",
      ticket: (args.p_ticket as string) ?? null, arrive_a: clic, appele_a: null, entre_a: null, termine_a: null, nb_appels: 0,
      renvoye_fin_a: null, position_manuelle: null, heure_initiale: null, occupe_creneau: false, sans_rendez_vous: true, version: 1,
      prenom: (args.p_prenom as string) ?? "", nom: (args.p_nom as string) ?? "", motif: (args.p_motif as string) ?? null,
    }] } };
  }

  const p = j.rdvs.find((x) => x.id === id);
  if (!p) return { journee: j };
  const r = rang(p.statut);
  const change = new Map<string, Partial<PatientSalle>>();
  const suite: Omit<Simulation, "journee"> = {};
  const poser = (champs: Partial<PatientSalle>) => change.set(p.id, champs);
  const autre = (statut: StatutSalle) => j.rdvs.find((x) => x.medecin_id === p.medecin_id && x.statut === statut && x.id !== p.id);
  const arrivee = p.arrive_a ?? clic;

  switch (fonction) {
    case "salle_arriver":
      if (r < 1) poser({ statut: "present", arrive_a: (args.p_arrivee as string) ?? clic, ticket: p.ticket ?? (args.p_ticket as string) ?? null });
      break;
    case "salle_annuler_arrivee":
      if (p.statut !== "present") break;
      poser(p.sans_rendez_vous ? { statut: "annule" }
        : { statut: "confirme", arrive_a: null, position_manuelle: null, renvoye_fin_a: null, nb_appels: 0 });
      break;
    case "salle_modifier_arrivee": {
      if (!p.arrive_a) break;
      const appel = p.entre_a ?? p.appele_a;
      if (appel && Date.parse(args.p_arrivee as string) > Date.parse(appel)) {
        return { journee: j, refus: "Le patient a été appelé avant cette heure." };
      }
      poser({ arrive_a: args.p_arrivee as string });
      break;
    }
    case "salle_appeler": {
      if (p.statut === "appele") poser({ nb_appels: p.nb_appels + 1, appele_a: clic });
      if (r >= 2) break;
      const avant = autre("appele");
      if (avant) {
        change.set(avant.id, { statut: "present" });
        suite.remplace = avant.id;
      }
      poser({ statut: "appele", appele_a: clic, nb_appels: p.nb_appels + 1, arrive_a: arrivee });
      break;
    }
    case "salle_ne_repond_pas":
      if (p.statut === "appele") poser({ statut: "present", renvoye_fin_a: clic, position_manuelle: null });
      break;
    case "salle_faire_entrer": {
      if (r >= 3) break;
      const avant = autre("en_consultation");
      if (avant) {
        change.set(avant.id, { statut: "honore", termine_a: clic });
        suite.termine = avant.id;
      }
      poser({ statut: "en_consultation", entre_a: clic, termine_a: null, arrive_a: arrivee, position_manuelle: null, renvoye_fin_a: null });
      break;
    }
    case "salle_terminer":
      if (r < 4) poser({ statut: "honore", termine_a: clic, arrive_a: arrivee, position_manuelle: null, renvoye_fin_a: null });
      break;
    case "salle_marquer_parti":
      // Règle : « Parti » ne concerne que les patients arrivés.
      if ((r === 1 || r === 2) && p.arrive_a) poser({ statut: "parti", position_manuelle: null });
      break;
    case "salle_marquer_non_honore":
      if (r === 0) poser({ statut: "absent" });
      break;
    case "salle_finir": {
      const fin = args.p_statut as StatutSalle;
      if (r >= 4 || (fin === "absent" && r > 0) || (fin === "parti" && ((r !== 1 && r !== 2) || !p.arrive_a))) break;
      poser({ statut: fin, termine_a: p.statut === "en_consultation" ? clic : null, position_manuelle: null, renvoye_fin_a: null });
      break;
    }
    case "salle_annuler":
      if (r === 0) poser({ statut: "annule" });
      break;
    case "salle_placer":
      if (p.statut === "present") poser({ position_manuelle: (args.p_position as number) ?? null });
      break;
    case "salle_transferer":
      if (r === 0) return { journee: j, refus: T.organiser.transfererCoupe };
      if (p.statut === "present" && args.p_vers !== p.medecin_id) poser(transfere(p, args.p_vers as string));
      break;
    case "salle_corriger":
      if (r < 2 || p.statut === "annule") break;
      poser({
        statut: p.arrive_a ? "present" : "confirme", appele_a: null, entre_a: null, termine_a: null,
        nb_appels: p.statut === "appele" ? Math.max(p.nb_appels - 1, 0) : p.nb_appels,
      });
      break;
  }
  if (change.size === 0) return { journee: j };
  return { journee: { ...j, rdvs: j.rdvs.map((x) => (change.has(x.id) ? { ...x, ...change.get(x.id) } : x)) }, ...suite };
}

/** La journée telle que l'assistante l'a laissée : ce que dit la base, plus ses gestes pas encore envoyés. */
export function avecActions(j: Journee, actions: ActionLocale[]): Journee {
  const defaites = new Set(actions.map((a) => a.args.p_cible));
  return actions.filter((a) => a.attente && !a.refus && !defaites.has(a.action)).reduce((etat, a) => simuler(etat, a).journee, j);
}

/** « B03 » : le numéro suivant parmi ceux de cet appareil. */
export function ticketLocal(j: Journee, lettre: string): string {
  const numeros = j.rdvs.map((p) => p.ticket ?? "").filter((t) => t.startsWith(lettre)).map((t) => Number(t.slice(1)) || 0);
  return `${lettre}${String(Math.max(0, ...numeros) + 1).padStart(2, "0")}`;
}

/** Sans I ni O, que l'on confond avec 1 et 0. */
export const LETTRES = "ABCDEFGHJKLMNPQRSTUVWXYZ";

/** Repli quand le serveur n'a pas encore attribué de lettre à cet appareil. */
export function lettreAuHasard(j: Journee, hasard = Math.random()): string {
  const prises = new Set(j.rdvs.map((p) => p.ticket?.[0]));
  const libres = [...LETTRES].filter((l) => !prises.has(l));
  const choix = libres.length ? libres : [...LETTRES];
  return choix[Math.floor(hasard * choix.length)];
}

/** Une journée sans liste connue : les médecins et leurs réglages, aucun patient. */
export const journeeVide = (modele: Journee, date: string): Journee => ({
  ...modele, date, rdvs: [], reportes: [], ...(modele.fin && { fin: { signalees: [], medecins: {}, veille: [] } }), medecins: modele.medecins.map((m) => ({ ...m, absent: false, retour: null, ...(m.absence_salle !== undefined && { absence_salle: false }) })),
});
