/*
 * L'ordre des annonces sur la TV : un carillon, puis « Ticket cinq, cabinet un »
 * dans chaque langue choisie. Deux appels proches se suivent sans se couvrir.
 * Des sons fabriqués à l'avance seulement : rien n'est synthétisé pendant l'appel.
 */
import type { AppelTv, Langue } from "./etat.ts";

/** Les sons présents : « fr/ticket-05 » → adresse, ou version du fichier de `public/sons`. */
export type Sons = Record<string, string>;

/** Un appel plus vieux n'est plus annoncé : la TV vient de se rallumer, ou de retrouver l'accueil. */
export const AGE_MAX = 30;

const deux = (n: number) => `${n}`.padStart(2, "0");

/**
 * Les sons d'un appel, une suite par langue. Il manque un son dans une langue :
 * elle est sautée. Un ticket créé hors connexion (« B03 ») n'a pas de son.
 */
export function sonsDe(a: Pick<AppelTv, "ticket" | "cabinet">, langues: readonly Langue[], sons: Sons): string[][] {
  if (!a.ticket || !/^\d{1,2}$/.test(a.ticket) || Number(a.ticket) === 0) return [];
  const voulus = [`ticket-${deux(Number(a.ticket))}`, ...(a.cabinet ? [`cabinet-${deux(a.cabinet)}`] : [])];
  return langues.map((l) => voulus.map((v) => `${l}/${v}`)).filter((suite) => suite.every((s) => s in sons));
}

interface Lecteur {
  carillon: () => Promise<void>;
  /** Joue un enregistrement jusqu'au bout. Ne rejette jamais : un son illisible est ignoré. */
  jouer: (son: string) => Promise<void>;
  /** Le son est démarré et n'est pas coupé. */
  audible: () => boolean;
  sons: Sons;
}

export function creerAnnonceur({ carillon, jouer, audible, sons }: Lecteur) {
  let connus: Set<string> | null = null;
  let presents = new Map<string, AppelTv>();
  let langues: readonly Langue[] = ["fr"];
  let file: string[] = [];
  let enCours: Promise<void> | null = null;

  async function derouler() {
    await null; // sinon `enCours` serait posé après sa propre fin
    while (file.length > 0) {
      const cle = file.shift()!;
      const appel = presents.get(cle);
      if (!appel || !audible()) continue;
      await carillon();
      for (const suite of sonsDe(appel, langues, sons)) {
        for (const son of suite) {
          // Entré, annulé ou rappelé entre-temps : la suite n'a plus lieu d'être dite.
          if (!presents.has(cle) || !audible()) break;
          await jouer(son);
        }
      }
    }
    enCours = null;
  }

  return {
    /** Le nouvel état de l'écran. Au premier, rien n'est annoncé : ces appels sont anciens. */
    recevoir(appels: AppelTv[], choisies: readonly Langue[]) {
      langues = choisies;
      presents = new Map(appels.map((a) => [a.cle, a]));
      file = file.filter((c) => presents.has(c));
      if (connus) {
        // Du plus ancien au plus récent, dans l'ordre où l'accueil a appelé.
        for (const a of [...appels].reverse()) if (!connus.has(a.cle) && a.age <= AGE_MAX) file.push(a.cle);
      }
      connus = new Set([...(connus ?? []), ...presents.keys()]);
      enCours ??= file.length > 0 ? derouler() : null;
    },
    /** Pour les essais : la fin de ce qui est en train d'être dit. */
    fini: () => enCours ?? Promise.resolve(),
  };
}
