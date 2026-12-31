/* Les sons d'une voix : noms de fichiers, phrases, reconnaissance d'un MP3. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { enLettres, estMp3, phraseDuSon, sonDuFichier, SONS_ATTENDUS } from "../../lib/salle-attente/tv/voix.ts";

test("170 sons, sans doublon", () => {
  assert.equal(new Set(SONS_ATTENDUS).size, 170);
  assert.ok(SONS_ATTENDUS.includes("ticket-150") && SONS_ATTENDUS.includes("cabinet-20"));
});
test("les noms de fichiers courants sont reconnus, les autres refusés", () => {
  for (const [nom, son] of [
    ["ticket-01.mp3", "ticket-01"], ["Ticket 7.MP3", "ticket-07"], ["cabinet_03 (1).mp3", "cabinet-03"], ["ticket99.mp3", "ticket-99"], ["ticket-005.mp3", "ticket-05"],
    ["ticket-00.mp3", null], ["ticket-100.mp3", "ticket-100"], ["Ticket 150.mp3", "ticket-150"], ["ticket-151.mp3", null], ["cabinet-100.mp3", null], ["cabinet-21.mp3", null], ["ticket-01.wav", null], ["bonjour.mp3", null], ["mon ticket-01.mp3", null],
  ]) assert.equal(sonDuFichier(nom), son, nom);
});
test("les nombres s'écrivent en toutes lettres", () => {
  for (const [n, t] of [[1, "un"], [17, "dix-sept"], [20, "vingt"], [21, "vingt et un"], [35, "trente-cinq"], [70, "soixante-dix"], [71, "soixante et onze"], [77, "soixante-dix-sept"], [80, "quatre-vingts"], [81, "quatre-vingt-un"], [91, "quatre-vingt-onze"], [99, "quatre-vingt-dix-neuf"], [100, "cent"], [101, "cent un"], [121, "cent vingt et un"], [150, "cent cinquante"]])
    assert.equal(enLettres(n), t);
  assert.equal(new Set(Array.from({ length: 150 }, (_, i) => enLettres(i + 1))).size, 150);
  assert.equal(phraseDuSon("cabinet-03"), "Cabinet trois.");
});
test("un MP3 se reconnaît à son contenu", () => {
  assert.ok(estMp3(new Uint8Array([0x49, 0x44, 0x33, 4])));
  assert.ok(estMp3(new Uint8Array([0xff, 0xfb, 0x90, 0])));
  for (const faux of [[], [0x52, 0x49, 0x46, 0x46], [0xff, 0xf1, 0x50], [0xff, 0xd8, 0xff]]) assert.ok(!estMp3(new Uint8Array(faux)));
});
