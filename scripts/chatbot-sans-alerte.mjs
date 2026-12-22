/*
 * Isole les essais de l'assistant de la production, dont la base est la même.
 * Préchargé devant un serveur LOCAL, et importé par les scripts verif-chatbot* :
 *
 * - alertes : les cloches sont notées dans un fichier au lieu d'être posées,
 *   et la messagerie se présente comme « simulée », donc aucun e-mail ne part ;
 * - interrupteur : `actif` vit dans un fichier temporaire. Sans cela,
 *   l'allumer pour un essai afficherait la bulle sur le vrai site.
 *
 * Usage :
 *   CHATBOT_JOURNAL=/chemin/alertes.jsonl \
 *   NODE_OPTIONS="--import ./scripts/chatbot-sans-alerte.mjs" npx next start -p 3107
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const INTERRUPTEUR = path.join(os.tmpdir(), "docteur224-chatbot-actif.json");
const origine = globalThis.fetch;

/** Modifie chaque ligne d'une réponse PostgREST (objet ou tableau). */
async function retoucher(reponse, champs) {
  const forcer = (l) => {
    if (!l || typeof l !== "object") return l;
    return { ...l, ...Object.fromEntries(Object.entries(champs).filter(([c]) => c in l)) };
  };
  const d = await reponse.json();
  return Response.json(Array.isArray(d) ? d.map(forcer) : forcer(d));
}

globalThis.fetch = async (cible, options) => {
  const url = String(cible?.url ?? cible);
  const methode = (options?.method ?? cible?.method ?? "GET").toUpperCase();
  if (url.includes("/rest/v1/notifications") && methode === "POST") {
    if (process.env.CHATBOT_JOURNAL) appendFileSync(process.env.CHATBOT_JOURNAL, `${options?.body}\n`);
    return new Response(null, { status: 201 });
  }
  const reglages = url.includes("/rest/v1/chatbot_reglages");
  if (reglages && methode === "PATCH") {
    const { actif, ...reste } = JSON.parse(options.body);
    if (actif !== undefined) writeFileSync(INTERRUPTEUR, JSON.stringify({ actif }));
    if (!Object.keys(reste).length) return new Response(null, { status: 204 });
    return origine(cible, { ...options, body: JSON.stringify(reste) });
  }
  const reponse = await origine(cible, options);
  if (methode !== "GET" || !reponse.ok) return reponse;
  if (url.includes("/rest/v1/config_messagerie")) return retoucher(reponse, { mode: "simule" });
  if (reglages && existsSync(INTERRUPTEUR)) {
    return retoucher(reponse, JSON.parse(readFileSync(INTERRUPTEUR, "utf8")));
  }
  return reponse;
};
