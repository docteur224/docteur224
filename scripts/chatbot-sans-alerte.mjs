/*
 * Préchargé devant un serveur LOCAL, neutralise les alertes d'escalade : les
 * cloches sont notées dans un fichier au lieu d'être posées, et la messagerie
 * se présente comme « simulée », donc aucun e-mail ne part.
 *
 * Usage :
 *   CHATBOT_JOURNAL=/chemin/alertes.jsonl \
 *   NODE_OPTIONS="--import ./scripts/chatbot-sans-alerte.mjs" npx next start -p 3107
 */
import { appendFileSync } from "node:fs";

const origine = globalThis.fetch;
globalThis.fetch = async (cible, options) => {
  const url = String(cible?.url ?? cible);
  const methode = (options?.method ?? cible?.method ?? "GET").toUpperCase();
  if (url.includes("/rest/v1/notifications") && methode === "POST") {
    if (process.env.CHATBOT_JOURNAL) appendFileSync(process.env.CHATBOT_JOURNAL, `${options?.body}\n`);
    return new Response(null, { status: 201 });
  }
  const reponse = await origine(cible, options);
  if (url.includes("/rest/v1/config_messagerie") && reponse.ok) {
    const forcer = (l) => (l && typeof l === "object" ? { ...l, mode: "simule" } : l);
    const d = await reponse.json();
    return Response.json(Array.isArray(d) ? d.map(forcer) : forcer(d));
  }
  return reponse;
};
