/*
 * Tests unitaires : lecture d'une table au-delà du plafond de l'API.
 *
 * Usage : node --test "scripts/tests/*.test.mjs"
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { lireTout } from "../../lib/lecture-complete.ts";

const table = (n) => {
  const lignes = Array.from({ length: n }, (_, i) => ({ id: i }));
  return async (de, a) => ({ data: lignes.slice(de, Math.min(a + 1, de + 1000)), error: null });
};

for (const n of [0, 1, 999, 1000, 1001, 2345]) {
  test(`${n} lignes : toutes lues, une seule fois`, async () => {
    const lues = await lireTout(table(n));
    assert.equal(lues.length, n);
    assert.equal(new Set(lues.map((l) => l.id)).size, n);
  });
}

test("une page en échec fait échouer la lecture, jamais une liste tronquée", async () => {
  await assert.rejects(lireTout(async (de) => (de ? { data: null, error: new Error("coupure") } : table(1000)(0, 999))));
});
