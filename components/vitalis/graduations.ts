/** Graduations entières et rondes d'un axe : zéro, puis quatre pas au plus. */
export function graduations(max: number): number[] {
  const brut = Math.max(1, max / 4);
  const ordre = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 5, 10].map((m) => m * ordre).find((p) => p >= brut)!;
  const nombre = Math.max(1, Math.ceil(max / pas));
  return Array.from({ length: nombre + 1 }, (_, i) => i * pas);
}
