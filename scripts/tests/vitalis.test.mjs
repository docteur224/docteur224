/*
 * Tests unitaires : identité VITALIS de la console.
 *
 *   Isolation : toute règle est cantonnée à la console. Une seule qui y
 *     échapperait repeindrait le site public ou les autres espaces, la
 *     feuille restant chargée après une navigation interne.
 *   Contrastes : WCAG AA dans les deux modes, 4,5:1 pour le texte et 3:1 pour
 *     les contours de champs, les icônes et l'anneau de focus.
 *   Tokens : les couleurs ne s'écrivent qu'à leur définition.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { graduations } from "../../components/vitalis/graduations.ts";
import { contraste } from "../../lib/charte-couleurs.ts";

const DOSSIER = fileURLToPath(new URL("../../components/vitalis/", import.meta.url));
const lire = (nom) => readFileSync(DOSSIER + nom, "utf8").replace(/\r\n/g, "\n");
const css = lire("vitalis.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** Sélecteurs de premier niveau, y compris dans les @media ; hors @keyframes. */
function selecteurs(source) {
  const sansImages = source.replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
  return [...sansImages.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim()).filter((s) => !s.startsWith("@"));
}

/** Découpe une liste de sélecteurs sans couper dans :is(…). */
function branches(selecteur) {
  let niveau = 0;
  return selecteur.split("").reduce((liste, c) => {
    if (c === "(") niveau++;
    if (c === ")") niveau--;
    if (c === "," && niveau === 0) liste.push("");
    else liste[liste.length - 1] += c;
    return liste;
  }, [""]).map((s) => s.trim());
}

test("aucune règle ne s'applique hors de la console", () => {
  const fuites = selecteurs(css).flatMap(branches).filter((s) => !/(^|\s)\.vt(-pont)?(?![\w-])/.test(s));
  assert.deepEqual(fuites, []);
});

function tokens(ouverture) {
  const bloc = css.slice(css.indexOf(ouverture)).split("}")[0];
  return Object.fromEntries([...bloc.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/g)].map((m) => [m[1], m[2]]));
}
const clair = tokens("\n.vt {");
const MODES = { clair, sombre: { ...clair, ...tokens('\n[data-theme="dark"] .vt {') } };

const TEXTES = [
  ["ink", "bg"], ["ink", "surface"], ["ink", "tint"], ["muted", "bg"], ["muted", "surface"], ["muted", "line"],
  ["primary", "surface"], ["primary", "tint"], ["primary", "bg"], ["accent-text", "surface"], ["accent-text", "tint"],
  ["on-primary", "primary"], ["on-primary", "primary-hover"], ["on-primary", "primary-active"],
  ["on-danger", "danger"], ["on-danger", "danger-hover"], ["danger", "surface"],
  ["success", "success-bg"], ["warning", "warning-bg"], ["danger", "danger-bg"],
];
const CONTOURS = [
  ["control", "surface"], ["focus", "surface"], ["focus", "bg"], ["accent", "surface"],
  ["chart-1", "surface"], ["chart-2", "surface"], ["chart-3", "surface"], ["chart-4", "surface"],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`serie-${n}`, "surface"]),
];

for (const [mode, t] of Object.entries(MODES)) {
  test(`contrastes en mode ${mode}`, () => {
    for (const [seuil, paires] of [[4.5, TEXTES], [3, CONTOURS]]) {
      for (const [a, b] of paires) {
        const r = contraste(t[a], t[b]);
        assert.ok(r >= seuil, `--${a} sur --${b} : ${r.toFixed(2)} au lieu de ${seuil}`);
      }
    }
  });
}

test("les composants n'écrivent aucune couleur ni aucun emoji", () => {
  for (const nom of readdirSync(DOSSIER).filter((f) => /\.tsx?$/.test(f))) {
    const source = lire(nom).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(source, /#[0-9a-f]{3,8}\b|rgba?\(/i, nom);
    assert.doesNotMatch(source, /\p{Extended_Pictographic}/u, nom);
  }
});

test("les graduations d'un axe sont rondes et couvrent le maximum", () => {
  assert.deepEqual(graduations(0), [0, 1]);
  assert.deepEqual(graduations(3), [0, 1, 2, 3]);
  assert.deepEqual(graduations(21), [0, 10, 20, 30]);
  for (const max of [1, 5, 7, 18, 47, 99, 100, 1234, 98765]) {
    const g = graduations(max);
    assert.ok(g.at(-1) >= max && g.length <= 5 && g.every(Number.isInteger), `${max} → ${g}`);
  }
});

const RACINE = fileURLToPath(new URL("../../", import.meta.url));
for (const [role, menu, minimum] of [
  ["admin", "components/admin/menu-admin.ts", 20],
  ["etablissement", "components/etablissement/menu-etablissement.ts", 6],
  ["assistant", "components/assistant/menu-assistant.ts", 7],
]) {
  test(`${role} : chaque page du menu allume son onglet, jamais « Accueil » par défaut`, () => {
    const barre = readFileSync(RACINE + "components/mobile/TabBarMobile.tsx", "utf8").replace(/\r\n/g, "\n");
    const debut = barre.indexOf(`\n  ${role}: [\n`);
    const onglets = barre.slice(debut, barre.indexOf("\n  ],", debut));
    const pages = [...readFileSync(RACINE + menu, "utf8").matchAll(/href: "(\/espace-[a-z]+\/[\w-]+)"/g)].map((m) => m[1]);
    assert.ok(debut > 0 && pages.length >= minimum, "le menu ou la barre n'a pas été lu");
    assert.deepEqual(pages.filter((p) => !onglets.includes(`"${p}"`)), []);
  });
}
