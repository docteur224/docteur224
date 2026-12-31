/*
 * Ce que l'appareil garde pour travailler sans réseau (IndexedDB) : la liste du
 * jour et celle du lendemain, les gestes à envoyer, et de quoi rouvrir l'écran.
 * Heure, nom, motif et statut seulement : jamais le dossier médical.
 *
 * Rien n'est écrit tant qu'aucune salle n'est ouverte pour ce compte. La marque
 * dans localStorage évite de créer une base vide chez tous les autres.
 */
import type { ActionLocale } from "@/lib/salle-attente/hors-ligne/simuler";
import { oublierTv } from "@/lib/salle-attente/tv/canal";

const NOM = "d224-salle";
const MARQUE = "d224-salle";
const canal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(NOM);

/** Page de la salle à rouvrir sans réseau, ou null si cet appareil n'a rien gardé. */
export function pageGardee(): string | null {
  try {
    return localStorage.getItem(MARQUE);
  } catch {
    return null;
  }
}

let ouverture: Promise<IDBDatabase> | null = null;
function ouvrir(): Promise<IDBDatabase> {
  return ouverture ??= new Promise<IDBDatabase>((ok, ko) => {
    const d = indexedDB.open(NOM, 1);
    d.onupgradeneeded = () => {
      d.result.createObjectStore("actions", { keyPath: "ordre", autoIncrement: true }).createIndex("action", "action", { unique: true });
      d.result.createObjectStore("infos");
    };
    d.onsuccess = () => {
      const perdue = () => { ouverture = null; };
      d.result.onclose = perdue;
      d.result.onversionchange = () => { d.result.close(); perdue(); };
      ok(d.result);
    };
    d.onerror = () => ko(d.error);
    d.onblocked = () => ko(new Error("Stockage occupé"));
  }).catch((e) => {
    ouverture = null;
    throw e;
  });
}

/** Une transaction ; rend le résultat une fois l'écriture vraiment enregistrée. */
async function dans<T>(magasin: "actions" | "infos", mode: IDBTransactionMode, faire: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const base = await ouvrir();
  return new Promise((ok, ko) => {
    // « strict » : l'écriture est sur le disque, une coupure de courant ne la perd pas.
    const t = base.transaction(magasin, mode, { durability: "strict" });
    const r = faire(t.objectStore(magasin));
    t.oncomplete = () => ok(r ? r.result : (undefined as T));
    t.onerror = t.onabort = () => ko(t.error ?? new Error("Écriture impossible"));
  });
}

/* ---- Gestes à envoyer ------------------------------------------------------------ */

const prevenir = () => canal?.postMessage("actions");

/** Un autre onglet a ajouté, envoyé ou retiré un geste, ou tout effacé. */
export function surChangement(faire: (quoi: "actions" | "effacee") => void) {
  canal?.addEventListener("message", (e) => faire(e.data));
}

export const lireActions = async (): Promise<ActionLocale[]> => (pageGardee() ? dans("actions", "readonly", (s) => s.getAll()) : []);

export async function deposer(a: ActionLocale): Promise<ActionLocale> {
  const ordre = (await dans("actions", "readwrite", (s) => s.add(a))) as number;
  prevenir();
  return { ...a, ordre };
}

/** Modifie un geste s'il est toujours là. Rend null s'il a été retiré entre-temps. */
export async function modifier(ordre: number, champs: (a: ActionLocale) => Partial<ActionLocale> | null): Promise<ActionLocale | null> {
  let suite: ActionLocale | null = null;
  await dans("actions", "readwrite", (s) => {
    const lu = s.get(ordre);
    lu.onsuccess = () => {
      const nouveau = lu.result && champs(lu.result);
      if (nouveau) s.put(suite = { ...lu.result, ...nouveau });
    };
  });
  prevenir();
  return suite;
}

/** Retire un geste. Avec `siJamaisEnvoye`, seulement si la base n'a jamais pu le voir. */
export async function retirer(ordre: number, siJamaisEnvoye = false): Promise<boolean> {
  let fait = false;
  await dans("actions", "readwrite", (s) => {
    const lu = s.get(ordre);
    lu.onsuccess = () => {
      if (!lu.result || (siJamaisEnvoye && lu.result.essais > 0)) return;
      fait = true;
      s.delete(ordre);
    };
  });
  prevenir();
  return fait;
}

/* ---- Listes et réglages gardés ------------------------------------------------------ */

export const lireInfo = async <T>(cle: string): Promise<T | null> =>
  pageGardee() ? ((await dans("infos", "readonly", (s) => s.get(cle))) as T | undefined) ?? null : null;
export const garderInfo = (cle: string, valeur: unknown): Promise<unknown> => dans("infos", "readwrite", (s) => s.put(valeur, cle));

/** Efface les listes d'avant ce jour. À n'appeler qu'une fois tout envoyé. */
export async function effacerListesAvant(jour: string) {
  if (!pageGardee()) return;
  await dans("infos", "readwrite", (s) => s.delete(IDBKeyRange.bound("journee:", `journee:${jour}`, false, true)));
}

/** Ce qui permet de rouvrir l'écran, en attendant de savoir si ce compte a une salle. */
const enAttente = new Map<string, unknown>();
let titulaire: string | null = null;

/** Cet appareil sert une salle : on garde désormais de quoi travailler sans réseau. */
export async function servirSalle(compte: string, page: string) {
  if (titulaire === compte && pageGardee()) return;
  localStorage.setItem(MARQUE, page);
  if ((await lireInfo("titulaire")) !== compte) {
    // Un autre compte servait ici : ses listes partent, ses gestes à envoyer restent.
    await dans("infos", "readwrite", (s) => {
      const appareil = s.get("appareil");
      appareil.onsuccess = () => {
        s.clear();
        if (appareil.result) s.put(appareil.result, "appareil");
        s.put(compte, "titulaire");
      };
    });
  }
  titulaire = compte;
  for (const [cle, valeur] of enAttente) await garderInfo(cle, valeur);
  void navigator.storage?.persist?.().catch(() => {});
}

/** Le compte dont la session est encore dans ce navigateur, sans demander au serveur. */
export async function titulaireLocal(): Promise<string | null> {
  if (!/(?:^|; )sb-[^=]*-auth-token/.test(document.cookie)) return null;
  return lireInfo<string>("titulaire").catch(() => null);
}

/** Une donnée du compte, relue sur l'appareil quand le réseau manque. */
export const secoursLocal = <T,>(cle: string) => ({
  async lire(): Promise<T | null> {
    return (await titulaireLocal()) ? lireInfo<T>(cle).catch(() => null) : null;
  },
  garder(valeur: T) {
    enAttente.set(cle, valeur);
    if (titulaire) garderInfo(cle, valeur).catch(() => {});
  },
});

/* ---- Fin de session -------------------------------------------------------------------- */

/** Gestes pas encore envoyés, ou refusés et pas encore lus. */
export const actionsRestantes = async (): Promise<number> => (await lireActions().catch(() => [])).length;

/** Efface listes et réglages. Les gestes jamais envoyés, s'il y en a, restent. */
export async function effacerListes() {
  enAttente.clear();
  titulaire = null;
  oublierTv();
  if (!pageGardee()) return;
  await dans("infos", "readwrite", (s) => {
    const appareil = s.get("appareil");
    appareil.onsuccess = () => {
      s.clear();
      if (appareil.result) s.put(appareil.result, "appareil");
    };
  }).catch(() => {});
  if ((await actionsRestantes()) === 0) localStorage.removeItem(MARQUE);
  canal?.postMessage("effacee");
}
