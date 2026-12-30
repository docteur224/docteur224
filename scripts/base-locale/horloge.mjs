/*
 * Une horloge réglable pour les tests, dans la base JETABLE seulement.
 *
 * Les règles dépendent de l'heure (15 min de retard, créneau passé, minuit).
 * On recopie donc chaque fonction de la base locale en y remplaçant l'heure du
 * système par celle de `horloge.maintenant` : le reste du corps est inchangé.
 */
const REMPLACE = [
  [/\bnow\(\)/g, "horloge.now()"],
  [/\blocaltimestamp\b/gi, "(horloge.now() at time zone 'UTC')"],
  [/\bcurrent_date\b/gi, "(horloge.now() at time zone 'UTC')::date"],
  [/\blocaltime\b/gi, "(horloge.now() at time zone 'UTC')::time"],
  [/\bcurrent_time\b/gi, "(horloge.now() at time zone 'UTC')::time"],
];

export async function poserHorloge(client, instant) {
  await client.query(`
    create schema horloge;
    create table horloge.maintenant (t timestamptz);
    insert into horloge.maintenant values (pg_catalog.now());
    create function horloge.now() returns timestamptz language sql stable security definer
      as 'select t from horloge.maintenant';
    grant usage on schema horloge to public;
    grant execute on function horloge.now() to public;`);
  const { rows } = await client.query(`
    select pg_get_functiondef(p.oid) d from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and pg_get_functiondef(p.oid) ~* '(now\\(\\)|localtimestamp|current_date|localtime|current_time)'
       and not exists (select 1 from pg_depend e where e.objid = p.oid and e.deptype = 'e')`);
  for (const { d } of rows) await client.query(REMPLACE.reduce((s, [a, b]) => s.replace(a, b), d));
  await client.query(`
    alter table salle_journal alter column recu_a set default horloge.now();
    alter table rdv_transferts alter column fait_le set default horloge.now();`);
  await regler(client, instant);
}

/** `regler(client, "2027-03-10T10:40:00Z")` */
export const regler = (client, instant) => client.query("update horloge.maintenant set t = $1", [instant]);
