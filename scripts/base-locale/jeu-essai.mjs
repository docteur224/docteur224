/* Des personnes inventées, et de quoi agir à leur place comme le fait l'API. */
import { randomUUID } from "node:crypto";

export const JOUR = "2027-03-10"; // un mercredi
export const a = (heure, jour = JOUR) => `${jour}T${heure}:00Z`;
export const id = randomUUID;

/** Exécute avec l'identité d'un compte, dans le rôle que PostgREST emploie. */
export async function en(client, compte, sql, params = []) {
  await client.query("begin");
  try {
    await client.query(`set local role ${compte ? "authenticated" : "anon"}`);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(compte ? { sub: compte, role: "authenticated", aal: "aal2" } : { role: "anon" }),
    ]);
    const r = await client.query(sql, params);
    await client.query("commit");
    return r.rows;
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
}

/** Appelle une fonction par ses paramètres nommés, comme `supabase.rpc`. */
export async function rpc(client, compte, nom, args = {}) {
  const cles = Object.keys(args);
  const liste = cles.map((c, i) => `${c} => $${i + 1}`).join(", ");
  const valeurs = cles.map((c) => {
    const v = args[c];
    return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
  });
  const [ligne] = await en(client, compte, `select ${nom}(${liste}) as r`, valeurs);
  return ligne.r;
}

async function compte(c, role, prenom, nom) {
  const u = id();
  const email = `${prenom}.${nom}.${u.slice(0, 4)}@exemple.test`.toLowerCase();
  await c.query("insert into auth.users (id, email) values ($1, $2)", [u, email]);
  await c.query(
    `insert into utilisateurs (id, role, email, nom, prenom, statut) values ($1, $2, $3, $4, $5, 'actif')
     on conflict (id) do update set role = excluded.role, nom = excluded.nom, prenom = excluded.prenom, statut = 'actif'`,
    [u, role, email, nom, prenom]
  );
  return u;
}

async function medecin(c, nom, etablissement = null) {
  const m = await compte(c, "medecin", "Docteur", nom);
  await c.query(
    `insert into medecins (id, statut, etablissement_id) values ($1, 'valide', $2)
     on conflict (id) do update set statut = 'valide', etablissement_id = excluded.etablissement_id`,
    [m, etablissement]
  );
  await c.query("delete from horaires_types where medecin_id = $1", [m]);
  await c.query(
    `insert into horaires_types (medecin_id, jour_semaine, heure_debut, heure_fin)
     select $1, j, '08:00', '18:00' from generate_series(0, 6) j`,
    [m]
  );
  await c.query(
    `insert into abonnements (titulaire_id, type_titulaire, formule, periode, statut, date_debut, date_fin)
     values ($1, 'medecin', 'cabinet', 'mensuel', 'actif', '2027-01-01', '2028-01-01')`,
    [m]
  );
  return m;
}

const DROITS = ["peut_voir_agenda", "peut_confirmer_annuler", "peut_reprogrammer", "peut_creer_rdv", "peut_transferer"];
export const droits = (...noms) => Object.fromEntries((noms.length ? noms : DROITS).map((n) => [n, true]));

export async function peupler(c) {
  await c.query("update tarifs_plateforme set assistants_inclus = greatest(coalesce(assistants_inclus, 0), 5)");
  const gestionnaire = await compte(c, "etablissement", "Gestion", "Clinique");
  const etab = id();
  await c.query(
    "insert into etablissements (id, gestionnaire_id, nom, type, statut) values ($1, $2, 'Clinique Essai', 'clinique', 'valide')",
    [etab, gestionnaire]
  );
  const barry = await medecin(c, "Barry", etab);
  const diallo = await medecin(c, "Diallo", etab);
  const sylla = await medecin(c, "Sylla", etab); // de la clinique, confié à personne
  const camara = await medecin(c, "Camara"); // indépendant
  const conde = await medecin(c, "Conde"); // indépendant

  const assistante = await compte(c, "assistant", "Aissatou", "Accueil");
  const autreAssistante = await compte(c, "assistant", "Binta", "Ailleurs");
  const toutes = DROITS.join(", ");
  const vrai = DROITS.map(() => "true").join(", ");
  for (const [qui, chez] of [[assistante, barry], [autreAssistante, camara]]) {
    await c.query(`insert into assistants (id, medecin_id, ${toutes}) values ($1, $2, ${vrai})`, [qui, chez]);
  }

  const patients = [];
  for (const [p, n] of [["Mamadou", "Bah"], ["Fatou", "Sow"], ["Ibrahima", "Keita"], ["Mariama", "Balde"], ["Oumar", "Toure"]]) {
    const u = await compte(c, "patient", p, n);
    await c.query("insert into patients (id) values ($1) on conflict do nothing", [u]);
    patients.push(u);
  }
  return { gestionnaire, etab, barry, diallo, sylla, camara, conde, assistante, autreAssistante, patients };
}

/** Un rendez-vous posé directement, sans passer par les gardes du navigateur. */
export async function poserRdv(c, medecinId, heure, benef, champs = {}) {
  const r = id();
  const v = { date: JOUR, statut: "confirme", colonne: "patient_id", ...champs };
  await c.query(
    `insert into rendez_vous (id, medecin_id, date, heure, reserve_par, reserve_par_role, ${v.colonne}, motif, statut, source)
     values ($1, $2, $3, $4, $2, 'medecin', $5, 'Motif confidentiel', $6, 'cabinet')`,
    [r, medecinId, v.date, heure, benef, v.statut]
  );
  return r;
}
export const lire = async (c, r) => (await c.query("select * from rendez_vous where id = $1", [r])).rows[0];
