/*
 * Alerte allergie : un médicament prescrit correspond-il à une allergie
 * déclarée du patient ?
 *
 * Module PUR (testé par node --test). Les allergies sont du texte libre
 * (« Pénicilline », « aspirine », « sulfamides ») ; les médicaments ont une
 * DCI et une CLASSE. La comparaison se fait sur les trois, sans accents ni
 * casse, et passe par une table de synonymes — « allergique à la
 * pénicilline » doit alerter sur l'amoxicilline, qui ne contient pas le mot.
 *
 * Le nom peut être entouré d'autres mots (« allergie à la pénicilline ») ou
 * mal orthographié d'une ou deux lettres (« Pénecilline »).
 *
 * C'est une AIDE : un nom méconnaissable, ou une molécule absente de la base,
 * passera. L'écran le dit.
 */

export interface MedicamentCompare {
  libelle: string;
  dci?: string | null;
  classe?: string | null;
}

export interface CorrespondanceAllergie {
  allergie: string;
  /** Pourquoi : même molécule, ou même classe (nommée). */
  raison: string;
}

/** Sans accents, en minuscules, ponctuation ramenée à des espaces. */
export function normaliser(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Singulier approximatif : « pénicillines » et « pénicilline » se rejoignent. */
const racine = (mot: string) => (mot.length > 4 ? mot.replace(/[sx]$/, "") : mot);

/*
 * Ce qu'une allergie déclarée désigne, au-delà de son propre libellé.
 * Clés et valeurs normalisées. Une valeur est une classe (comparée à la
 * classe du médicament) ou une molécule (comparée à sa DCI).
 */
const SYNONYMES: Record<string, { classes?: string[]; molecules?: string[] }> = {
  penicilline: { classes: ["penicillines"] },
  "beta lactamine": { classes: ["penicillines", "cephalosporines"] },
  betalactamine: { classes: ["penicillines", "cephalosporines"] },
  cephalosporine: { classes: ["cephalosporines"] },
  sulfamide: { classes: ["sulfamides"] },
  sulfa: { classes: ["sulfamides"] },
  bactrim: { molecules: ["sulfamethoxazole"] },
  cotrimoxazole: { molecules: ["sulfamethoxazole"] },
  aspirine: { molecules: ["acide acetylsalicylique"], classes: ["ains"] },
  ains: { classes: ["ains"] },
  "anti inflammatoire": { classes: ["ains"] },
  "anti inflammatoires non steroidien": { classes: ["ains"] },
  macrolide: { classes: ["macrolides"] },
  quinolone: { classes: ["fluoroquinolones"] },
  fluoroquinolone: { classes: ["fluoroquinolones"] },
  cycline: { classes: ["tetracyclines"] },
  tetracycline: { classes: ["tetracyclines"] },
  aminoside: { classes: ["aminosides"] },
  morphine: { classes: ["opioides"] },
  opiace: { classes: ["opioides"] },
  opioide: { classes: ["opioides"] },
  codeine: { classes: ["opioides"] },
  iode: { classes: ["antiseptiques iodes"] },
  quinine: { molecules: ["quinine"] },
  artemisinine: { molecules: ["artemether", "artesunate", "dihydroartemisinine"] },
  iec: { classes: ["iec"] },
};

/** Ne vaut que seul : « produits de contraste iodés » n'est pas une allergie aux antiseptiques iodés. */
const SEULS = new Set(["iode"]);

/** Lettres d'écart admises dans un mot. Court, il doit être exact : à une lettre près, il en devient un autre. */
const tolerance = (mot: string) => (mot.length < 6 ? 0 : mot.length < 9 ? 1 : 2);

const mots = (texte: string) => normaliser(texte).split(" ").map(racine);

/** Nombre de lettres ajoutées, retirées, changées ou interverties, compté jusqu'à `max` + 1. */
function ecart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let avant: number[] = [];
  let ligne = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const suivante = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      suivante[j] = Math.min(ligne[j] + 1, suivante[j - 1] + 1, ligne[j - 1] + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) suivante[j] = Math.min(suivante[j], avant[j - 2] + 1);
    }
    [avant, ligne] = [ligne, suivante];
  }
  return ligne[b.length];
}

/** Lettres d'écart entre deux suites de mots, comparés un à un ; `null` si l'un d'eux est méconnaissable. */
function ecartMots(lus: string[], attendus: string[]): number | null {
  let total = 0;
  for (const [i, mot] of attendus.entries()) {
    const max = tolerance(mot);
    const e = ecart(lus[i], mot, max);
    if (e > max) return null;
    total += e;
  }
  return total;
}

/** Le texte cite-t-il ce nom ? 0 : en toutes lettres ; plus : à autant de lettres près ; `null` : non. */
function cite(texte: string, nom: string): number | null {
  const lus = mots(texte);
  const attendus = mots(nom);
  if (attendus.join("").length < 3) return null;
  let meilleur: number | null = null;
  for (let i = 0; i + attendus.length <= lus.length; i++) {
    const e = ecartMots(lus.slice(i, i + attendus.length), attendus);
    if (e !== null && (meilleur === null || e < meilleur)) meilleur = e;
  }
  return meilleur;
}

/** L'allergie nomme la molécule ou la classe du médicament au milieu d'autres mots, ou avec une faute. */
function rapprocher(allergie: string, medicament: MedicamentCompare): string | null {
  const classe = normaliser(medicament.classe ?? "");
  const molecules = (medicament.dci || medicament.libelle).split("+").map(normaliser);
  const memeClasse = `même classe : ${medicament.classe}`;
  const pistes: [nom: string, raison: string][] = molecules.map((m) => [m, "même molécule"]);
  if (classe) pistes.push([classe, memeClasse]);
  for (const [nom, vise] of Object.entries(SYNONYMES)) {
    if (SEULS.has(nom)) continue;
    if (vise.classes?.some((c) => racine(c) === racine(classe))) pistes.push([nom, memeClasse]);
    else if (vise.molecules?.some((m) => molecules.some((x) => x.includes(m)))) pistes.push([nom, "même molécule"]);
  }
  let proche: string | null = null;
  for (const [nom, raison] of pistes) {
    const e = cite(allergie, nom);
    if (e === 0) return raison;
    if (e !== null) proche ??= `${raison}, orthographe à vérifier`;
  }
  return proche;
}

/** Les allergies déclarées qui concernent ce médicament, avec la raison. */
export function allergiesConcernees(
  medicament: MedicamentCompare,
  allergies: string[]
): CorrespondanceAllergie[] {
  const dci = normaliser(medicament.dci ?? "");
  const libelle = normaliser(medicament.libelle);
  const classe = normaliser(medicament.classe ?? "");
  const molecule = `${dci} ${libelle}`;
  const resultats: CorrespondanceAllergie[] = [];

  for (const brute of allergies) {
    const allergie = normaliser(brute);
    if (allergie.length < 3) continue;
    const r = allergie.split(" ").map(racine).join(" ");

    // 1. La molécule elle-même, nommée dans l'allergie ou l'inverse.
    if (molecule.includes(allergie) || molecule.split(" ").map(racine).join(" ").includes(r)) {
      resultats.push({ allergie: brute, raison: "même molécule" });
      continue;
    }

    // 2. La classe nommée telle quelle (« pénicillines », « AINS »).
    if (classe && (racine(classe) === r || classe.split(" ").map(racine).join(" ") === r)) {
      resultats.push({ allergie: brute, raison: `même classe : ${medicament.classe}` });
      continue;
    }

    // 3. Les synonymes : l'allergie désigne une classe ou une molécule.
    const synonyme = SYNONYMES[allergie] ?? SYNONYMES[r];
    if (synonyme) {
      if (synonyme.classes?.some((c) => racine(c) === racine(classe))) {
        resultats.push({ allergie: brute, raison: `même classe : ${medicament.classe}` });
        continue;
      }
      if (synonyme.molecules?.some((m) => molecule.includes(m))) {
        resultats.push({ allergie: brute, raison: "même molécule" });
        continue;
      }
    }

    // 4. Le nom est entouré d'autres mots, ou mal orthographié.
    const raison = rapprocher(brute, medicament);
    if (raison) resultats.push({ allergie: brute, raison });
  }
  return resultats;
}

/** Allergies courantes, telles qu'elles s'écrivent. */
const ORTHOGRAPHES = [
  "Pénicilline", "Amoxicilline", "Ampicilline", "Bêta-lactamines", "Céphalosporines", "Sulfamides", "Bactrim", "Cotrimoxazole", "Aspirine",
  "Ibuprofène", "Paracétamol", "Macrolides", "Érythromycine", "Quinolones", "Fluoroquinolones", "Tétracyclines", "Aminosides",
  "Gentamicine", "Métronidazole", "Morphine", "Codéine", "Opioïdes", "Quinine", "Artémisinine", "Arachides",
];

/** « Pénecilline » → « Pénicilline » ; `null` si le nom est juste, ou inconnu. */
export function orthographeProche(allergie: string): string | null {
  let proche: { nom: string; e: number } | null = null;
  const lus = mots(allergie);
  for (const nom of ORTHOGRAPHES) {
    const attendus = mots(nom);
    const e = lus.length === attendus.length ? ecartMots(lus, attendus) : null;
    if (e === 0) return null;
    if (e !== null && (!proche || e < proche.e)) proche = { nom, e };
  }
  return proche?.nom ?? null;
}

/**
 * Références de la base que désigne un produit tapé à la main : leur DCI, l'une
 * de ses molécules ou leur nom commercial s'y trouve en toutes lettres.
 *
 * Sans cela, « amoxicilline » saisi au clavier n'aurait pas de classe, et
 * n'alerterait pas pour une allergie à la pénicilline.
 */
export function referencesNommees<M extends { dci: string; nomCommercial: string | null }>(libelle: string, references: M[]): M[] {
  const texte = ` ${normaliser(libelle)} `;
  const nomme = (nom: string) => normaliser(nom).length >= 3 && texte.includes(` ${normaliser(nom)} `);
  return references.filter((m) => [m.dci, ...m.dci.split("+"), m.nomCommercial ?? ""].some(nomme));
}

/** Complète un produit tapé à la main : d'abord par la référence qui déclenche l'alerte. */
export function completerProduit<P extends MedicamentCompare, M extends { dci: string; classe: string | null }>(
  produit: P, references: M[], allergies: string[]
): P {
  const complets = references.map((m) => ({ ...produit, dci: m.dci, classe: m.classe }));
  return complets.find((p) => allergiesConcernees(p, allergies).length > 0) ?? complets[0] ?? produit;
}
