/*
 * Imite, sur ce poste, ce que le site demande à Supabase : session, lectures de
 * tables, appels de fonctions. Tout est exécuté par la base JETABLE, sous le
 * rôle et l'identité de l'appelant : la RLS s'applique comme en vrai.
 *
 * Ne couvre que les requêtes employées par les écrans essayés. Ne sert à rien
 * d'autre : aucun mot de passe, aucun jeton signé.
 */
import http from "node:http";
import { connecter } from "./base.mjs";

export const PORT_API = 54330;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const utilisateur = (id) => ({ id, aud: "authenticated", role: "authenticated", email: "essai@exemple.test", app_metadata: {}, user_metadata: {}, created_at: "2027-01-01T00:00:00Z" });
export function session(id, exp = 4102444800 /* 2100 */) {
  const access_token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, role: "authenticated", exp, aal: "aal1" })}.${b64("factice")}`;
  return { access_token, refresh_token: `factice.${id}`, token_type: "bearer", expires_in: 3600, expires_at: exp, user: utilisateur(id) };
}
/** La clé de service, inventée elle aussi : la base jetable ne connaît que son rôle. */
export const CLE_SERVICE = `${b64({ alg: "HS256" })}.${b64({ role: "service_role" })}.${b64("factice")}`;
/** Le cookie de session, tel que @supabase/ssr l'écrit. */
export const cookieSession = (id, exp) => ({
  name: "sb-127-auth-token", value: `base64-${b64(session(id, exp))}`, domain: "localhost", path: "/",
});

const q = (n) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(n)) throw Object.assign(new Error(`Nom refusé : ${n}`), { statut: 400 });
  return `"${n}"`;
};

export async function ouvrirFauxSupabase() {
  const c = await connecter();
  await c.query("set search_path = public, extensions");
  const { rows: liens } = await c.query(`
    select conrelid::regclass::text de, a.attname col, confrelid::regclass::text vers, b.attname cible
      from pg_constraint k
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      join pg_attribute b on b.attrelid = k.confrelid and b.attnum = k.confkey[1]
     where contype = 'f' and connamespace = 'public'::regnamespace and array_length(conkey, 1) = 1`);

  /** « id, nom, table ( a, b ) » en liste de colonnes et d'imbrications. */
  function lireSelection(texte) {
    const sortie = [];
    let niveau = 0, mot = "";
    for (const ch of `${texte},`) {
      if (ch === "(") niveau++;
      if (ch === ")") niveau--;
      if (ch === "," && niveau === 0) { if (mot.trim()) sortie.push(mot.trim()); mot = ""; } else mot += ch;
    }
    return sortie;
  }
  let suite = 0;
  function objet(table, alias, selection) {
    const champs = lireSelection(selection).map((item) => {
      const m = item.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\s*\(([\s\S]*)\)$/);
      const json = item.match(/^(\w+):(\w+)->>(\w+)$/);
      if (json) return `'${json[1]}', ${alias}.${q(json[2])} ->> '${json[3]}'`;
      if (!m) return item === "*" ? null : `'${item.replace(/::.*/, "")}', ${alias}.${q(item.replace(/::.*/, ""))}`;
      const [, nom, autre, indice, dedans] = m;
      const x = `t${++suite}`;
      const versUn = liens.find((l) => l.de === table && l.vers === autre && (!indice || indice === "inner" || l.col === indice || indice.includes(l.col)));
      const versN = liens.find((l) => l.de === autre && l.vers === table);
      if (versUn) return `'${nom ?? autre}', (select ${objet(autre, x, dedans)} from ${q(autre)} ${x} where ${x}.${q(versUn.cible)} = ${alias}.${q(versUn.col)})`;
      if (versN) return `'${nom ?? autre}', (select coalesce(jsonb_agg(${objet(autre, x, dedans)}), '[]') from ${q(autre)} ${x} where ${x}.${q(versN.col)} = ${alias}.${q(versN.cible)})`;
      throw Object.assign(new Error(`Lien inconnu ${table} → ${autre}`), { statut: 400 });
    });
    return champs.includes(null) ? `to_jsonb(${alias})` : `jsonb_build_object(${champs.join(", ")})`;
  }
  const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", ilike: "ilike" };
  function condition(col, brut, params) {
    const non = brut.startsWith("not.");
    const [, op, valeur] = (non ? brut.slice(4) : brut).match(/^(\w+)\.([\s\S]*)$/);
    let sql;
    if (op === "is") sql = `r.${q(col)} is ${{ null: "null", true: "true", false: "false" }[valeur]}`;
    else if (op === "in") {
      params.push(valeur.slice(1, -1).split(",").map((v) => v.replace(/^"|"$/g, "")));
      sql = `r.${q(col)}::text = any($${params.length})`;
    } else {
      if (!OPS[op]) throw Object.assign(new Error(`Filtre inconnu ${op}`), { statut: 400 });
      params.push(valeur);
      sql = `r.${q(col)} ${OPS[op]} $${params.length}`;
    }
    return non ? `not (${sql})` : sql;
  }

  /** Les fichiers déposés, en mémoire. Réservé à la clé de service, comme un bucket sans policy. */
  const fichiers = new Map();
  function stockage(req, url, octets, role) {
    if (role !== "service_role") return { statut: 400, corps: { message: "Refusé" } };
    const chemin = url.pathname.slice("/storage/v1/object/".length);
    if (req.method === "POST") {
      // Le client envoie un formulaire pour un Blob, et des octets nus pour un tableau.
      fichiers.set(chemin, octets);
      return { corps: { Key: chemin, Id: chemin } };
    }
    if (req.method === "DELETE") {
      const noms = JSON.parse(octets.toString()).prefixes;
      return { corps: noms.filter((n) => fichiers.delete(`${chemin}/${n}`)).map((name) => ({ name })) };
    }
    const lu = fichiers.get(chemin);
    return lu ? { octets: lu } : { statut: 400, corps: { statusCode: "404", message: "Object not found" } };
  }

  async function traiter(req, url, brut) {
    const enStockage = url.pathname.startsWith("/storage/v1/object/");
    const corps = !enStockage && brut.length ? JSON.parse(brut.toString()) : undefined;
    const jeton = (req.headers.authorization ?? "").split(".")[1];
    const identite = jeton ? JSON.parse(Buffer.from(jeton, "base64url")) : {};
    const qui = identite.sub ?? null;
    const role = identite.role ?? "anon";
    if (enStockage) return stockage(req, url, brut, role);
    if (/^\/auth\/v1\/admin\/users\/[^/]+\/factors$/.test(url.pathname)) return { corps: [] };
    if (url.pathname === "/auth/v1/user") return qui ? { corps: utilisateur(qui) } : { statut: 401, corps: { message: "Sans session" } };
    if (url.pathname === "/auth/v1/token") return { corps: session(corps.refresh_token.split(".")[1]) };
    if (url.pathname === "/auth/v1/logout") return { statut: 204 };
    if (!url.pathname.startsWith("/rest/v1/")) return { statut: 404, corps: { message: "Absent" } };

    let sql, params = [];
    const nom = url.pathname.slice("/rest/v1/".length);
    const un = (req.headers.accept ?? "").includes("vnd.pgrst.object");
    if (nom.startsWith("rpc/")) {
      const args = corps ?? Object.fromEntries(url.searchParams);
      const cles = Object.keys(args);
      params = cles.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
      const appel = `${q(nom.slice(4))}(${cles.map((k, i) => `${q(k)} => $${i + 1}`).join(", ")})`;
      const { rows } = await c.query("select proretset, typtype from pg_proc p join pg_type t on t.oid = p.prorettype where proname = $1", [nom.slice(4)]);
      if (!rows.length) return { statut: 404, corps: { code: "PGRST202", message: "Fonction inconnue" } };
      sql = rows[0].proretset ? `select coalesce(jsonb_agg(x), '[]') v from ${appel} x` : `select to_jsonb(${appel}) v`;
    } else {
      const table = q(nom) && nom;
      const conditions = [], ordre = [];
      for (const [k, v] of url.searchParams) {
        if (["select", "limit", "offset", "columns", "on_conflict"].includes(k)) continue;
        if (k === "order") ordre.push(...v.split(",").map((o) => { const [col, sens] = o.split("."); return `r.${q(col)}${sens === "desc" ? " desc" : ""}`; }));
        else if (k === "or") throw Object.assign(new Error("« or » non imité"), { statut: 400 });
        else conditions.push(condition(k, v, params));
      }
      const ou = conditions.length ? `where ${conditions.join(" and ")}` : "";
      const rendu = objet(table, "r", url.searchParams.get("select") ?? "*");
      if (req.method === "PATCH") {
        const pose = Object.keys(corps).map((k) => { params.push(corps[k]); return `${q(k)} = $${params.length}`; });
        sql = `with w as (update ${q(table)} r set ${pose.join(", ")} ${ou} returning ${rendu} v) select coalesce(jsonb_agg(v), '[]') v from w`;
      } else if (req.method === "GET" || req.method === "HEAD") {
        const borne = Number(url.searchParams.get("limit")) || 1000;
        sql = `select coalesce(jsonb_agg(v), '[]') v from (select ${rendu} v from ${q(table)} r ${ou}
          ${ordre.length ? `order by ${ordre.join(", ")}` : ""} limit ${borne} offset ${Number(url.searchParams.get("offset")) || 0}) z`;
      } else if (req.method === "POST") {
        const lignes = Array.isArray(corps) ? corps : [corps];
        params.push(JSON.stringify(lignes));
        const cols = Object.keys(lignes[0]).map(q).join(", ");
        sql = `with r as (insert into ${q(table)} (${cols}) select ${cols} from jsonb_populate_recordset(null::${q(table)}, $1) returning *)
          select coalesce(jsonb_agg(${rendu}), '[]') v from r`;
      } else return { statut: 405, corps: { message: "Non imité" } };
    }
    await c.query("begin");
    try {
      await c.query(`set local role ${q(role)}`);
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ ...(qui && { sub: qui, aal: "aal1" }), role })]);
      const { v } = (await c.query(sql, params)).rows[0];
      await c.query("commit");
      if (un) return v.length === 1 ? { corps: v[0] } : { statut: 406, corps: { code: "PGRST116", message: "Aucune ligne", details: `The result contains ${v.length} rows` } };
      return { corps: v, nombre: Array.isArray(v) ? v.length : undefined };
    } catch (e) {
      await c.query("rollback");
      return { statut: /^PT(\d{3})$/.test(e.code) ? Number(e.code.slice(2)) : 400, corps: { code: e.code, message: e.message } };
    }
  }

  const erreurs = [];
  /** Pannes à simuler : `muet` ne répond à rien ; `perdre`, fonctions exécutées dont la réponse se perd. */
  const panne = { muet: false, perdre: new Set() };
  let tour = Promise.resolve();
  const serveur = http.createServer((req, res) => {
    const morceaux = [];
    req.on("data", (m) => morceaux.push(m)).on("end", () => {
      if (panne.muet) return req.socket.destroy();
      // Une seule connexion à la base : chacun son tour.
      tour = tour.then(async () => {
        const entetes = {
          "access-control-allow-origin": req.headers.origin ?? "*", "access-control-allow-credentials": "true",
          "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
          "access-control-allow-methods": "GET,POST,PATCH,DELETE,HEAD", "access-control-expose-headers": "content-range",
          "content-type": "application/json",
        };
        if (req.method === "OPTIONS") return res.writeHead(204, entetes).end();
        const r = await traiter(req, new URL(req.url, "http://x"), Buffer.concat(morceaux))
          .catch((e) => ({ statut: e.statut ?? 500, corps: { message: e.message } }));
        if (panne.perdre.delete(req.url.split("/rpc/")[1])) return req.socket.destroy();
        if ((r.statut ?? 200) >= 400 && r.statut !== 409) erreurs.push(`${r.statut} ${req.method} ${decodeURIComponent(req.url).slice(0, 160)} : ${r.corps?.message}`);
        if (r.octets) return res.writeHead(200, { ...entetes, "content-type": "audio/mpeg" }).end(r.octets);
        if (r.nombre !== undefined) entetes["content-range"] = `0-${Math.max(0, r.nombre - 1)}/${r.nombre}`;
        res.writeHead(r.statut ?? 200, entetes).end(req.method === "HEAD" || r.corps === undefined ? undefined : JSON.stringify(r.corps));
      });
    });
  });
  await new Promise((r) => serveur.listen(PORT_API, "127.0.0.1", r));
  return { erreurs, panne, fichiers, fermer: async () => { serveur.close(); serveur.closeAllConnections(); await tour; await c.end(); } };
}
