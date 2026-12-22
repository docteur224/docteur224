import assert from "node:assert/strict";
import test from "node:test";
import { decrirePiece, lireTranche, nettoyerNom, reconnaitre } from "../../lib/chatbot/pieces.ts";

const octets = (...morceaux) => new Uint8Array(Buffer.concat(morceaux.map((m) => Buffer.from(m))));

test("le contenu décide du type, pas l'extension", () => {
  assert.equal(reconnaitre(octets([0xff, 0xd8, 0xff, 0xe0])).mime, "image/jpeg");
  assert.equal(reconnaitre(octets([0x89], "PNG\r\n")).mime, "image/png");
  assert.equal(reconnaitre(octets("RIFF", [0, 0, 0, 0], "WEBP")).mime, "image/webp");
  assert.equal(reconnaitre(octets("%PDF-1.7")).genre, "document");
  assert.equal(reconnaitre(octets([0x1a, 0x45, 0xdf, 0xa3])).mime, "audio/webm");
  assert.equal(reconnaitre(octets([0, 0, 0, 24], "ftypmp42")).mime, "audio/mp4");
});

test("tout le reste est refusé", () => {
  for (const c of ["<html><script>", "<svg xmlns=", "MZ\x90", "PK\x03\x04", "RIFF0000WAVE", ""]) {
    assert.equal(reconnaitre(octets(c)), null, c);
  }
  assert.equal(reconnaitre(octets([0, 0, 0, 24], "ftypheic")), null, "photo HEIC, pas un vocal");
});

test("un nom de fichier est assaini", () => {
  assert.equal(nettoyerNom("../../etc/passwd", "f"), "passwd");
  assert.equal(nettoyerNom("C:\\Users\\moi\\analyse.pdf", "f"), "analyse.pdf");
  assert.equal(nettoyerNom("facture\u202Efdp.exe\n", "f"), "facturefdp.exe");
  assert.equal(nettoyerNom(" ", "fichier.pdf"), "fichier.pdf");
  const long = nettoyerNom("a".repeat(300) + ".pdf", "f");
  assert.equal(long.length, 120);
  assert.ok(long.endsWith(".pdf"));
});

test("aperçu en texte", () => {
  assert.equal(decrirePiece({ genre: "vocal", nom: "x", duree: 72 }), "Message vocal (1:12)");
  assert.equal(decrirePiece({ genre: "document", nom: "a.pdf", duree: null }), "a.pdf");
});

test("lecture par tranches, exigée par l'iPhone", () => {
  assert.equal(lireTranche(null, 100), null);
  assert.deepEqual(lireTranche("bytes=0-1", 100), { debut: 0, fin: 1 });
  assert.deepEqual(lireTranche("bytes=90-", 100), { debut: 90, fin: 99 });
  assert.deepEqual(lireTranche("bytes=-10", 100), { debut: 90, fin: 99 });
  assert.deepEqual(lireTranche("bytes=50-900", 100), { debut: 50, fin: 99 });
  assert.equal(lireTranche("bytes=100-", 100), "invalide");
});
