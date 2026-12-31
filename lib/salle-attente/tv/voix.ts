/*
 * Les sons d'une voix : 150 tickets et 20 cabinets par langue. Règles communes à
 * la console, aux routes serveur et aux essais.
 */
import type { Langue } from "./etat.ts";

const deux = (n: number) => `${n}`.padStart(2, "0");
const suite = (genre: string, n: number) => Array.from({ length: n }, (_, i) => `${genre}-${deux(i + 1)}`);
export const TICKETS = suite("ticket", 150);
export const CABINETS = suite("cabinet", 20);
export const SONS_ATTENDUS = [...TICKETS, ...CABINETS];
const ATTENDUS = new Set(SONS_ATTENDUS);
export const estSon = (v: unknown): v is string => typeof v === "string" && ATTENDUS.has(v);

export const numeroDuSon = (son: string) => Number(son.split("-")[1]);
/** « ticket-05 » → « Ticket 5 ». */
export const nomDuSon = (son: string) => `${son.startsWith("ticket") ? "Ticket" : "Cabinet"} ${numeroDuSon(son)}`;

/** Le son désigné par un nom de fichier : « ticket-05.mp3 », « Ticket 5.mp3 », « cabinet_03 (1).mp3 ». */
export function sonDuFichier(nom: string): string | null {
  const m = nom.toLowerCase().match(/^(ticket|cabinet)[\s_-]*(\d{1,3})(?:\s*\(\d+\))?\.mp3$/);
  const son = m && `${m[1]}-${deux(Number(m[2]))}`;
  return estSon(son) ? son : null;
}

export const TAILLE_MAX_SON = 512 * 1024;
/** Un MP3 commence par une étiquette ID3 ou par une trame (couche III). Le nom du fichier ne prouve rien. */
export const estMp3 = (o: Uint8Array) =>
  (o[0] === 0x49 && o[1] === 0x44 && o[2] === 0x33) || (o[0] === 0xff && (o[1] & 0xe6) === 0xe2);

const UNITES = ["", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const DIZAINES: Record<number, string> = { 2: "vingt", 3: "trente", 4: "quarante", 5: "cinquante", 6: "soixante" };

/** De 1 à 199 en toutes lettres : la voix n'a aucun chiffre à interpréter. */
export function enLettres(n: number): string {
  if (n >= 100) return n === 100 ? "cent" : `cent ${enLettres(n - 100)}`;
  if (n < 20) return UNITES[n];
  if (n < 70) {
    const [d, u] = [DIZAINES[Math.floor(n / 10)], n % 10];
    return u === 0 ? d : u === 1 ? `${d} et un` : `${d}-${UNITES[u]}`;
  }
  if (n === 71) return "soixante et onze";
  if (n < 80) return `soixante-${UNITES[n - 60]}`;
  return n === 80 ? "quatre-vingts" : `quatre-vingt-${UNITES[n - 80]}`;
}

/** Seul le français se génère : les autres langues n'ont ni phrases validées, ni voix sûre. */
export const LANGUE_GENEREE: Langue = "fr";
export const phraseDuSon = (son: string) =>
  `${son.startsWith("ticket") ? "Ticket" : "Cabinet"} ${enLettres(numeroDuSon(son))}.`;
export const PHRASE_ESSAI = "Ticket vingt et un, cabinet trois.";

export interface VoixAdmin {
  id: string;
  langue: Langue;
  nom: string;
  publiee: boolean;
  modele_id: string | null;
  modele_nom: string | null;
  cree_le: string;
  sons: { son: string; empreinte: string; essai: boolean }[];
}
export const adresseSon = (empreinte: string) => `/sons/voix/${empreinte}.mp3`;
