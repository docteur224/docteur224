/** Normalisation commune : minuscules, sans accents, apostrophes unifiées. */
export function normaliser(texte: string): string {
  return texte
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Le terme figure-t-il en mots ENTIERS ? (« avc » ne doit pas matcher « avcat »). */
export function contientTerme(texteNormalise: string, terme: string): boolean {
  const t = normaliser(terme);
  return t !== "" && ` ${texteNormalise} `.includes(` ${t} `);
}
