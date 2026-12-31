-- 0117 : salle d'attente, une lettre par appareil
--
-- Un ticket créé pendant une coupure porte la lettre de son appareil (« B03 »),
-- pour que deux appareils ne donnent jamais le même numéro. La lettre est
-- attribuée d'avance, quand l'appareil est connecté.
--
-- Sans cette migration, l'appareil tire sa lettre au hasard : le site marche.

create table if not exists salle_appareils (
  salle_id uuid not null references salles_attente (id) on delete cascade,
  /** Identifiant tiré au sort par le navigateur. Ni nom, ni modèle, ni compte. */
  appareil uuid not null,
  lettre text not null check (lettre ~ '^[A-Z]$'),
  vu_le timestamptz not null default now(),
  primary key (salle_id, appareil),
  unique (salle_id, lettre)
);
alter table salle_appareils enable row level security;
revoke all on salle_appareils from anon, authenticated;

/** La lettre de cet appareil dans cette salle. Sans I ni O, confondus avec 1 et 0. */
create or replace function salle_lettre_appareil(p_salle uuid, p_appareil uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_lettre text;
begin
  if auth.uid() is null or p_appareil is null or not coalesce(salle_visible(p_salle), false) then
    raise exception 'Cette salle d''attente ne vous est pas ouverte.' using errcode = '42501';
  end if;
  perform salle_verrou(p_salle);
  update salle_appareils set vu_le = now() where salle_id = p_salle and appareil = p_appareil returning lettre into v_lettre;
  if found then return v_lettre; end if;

  select l into v_lettre from regexp_split_to_table('ABCDEFGHJKLMNPQRSTUVWXYZ', '') l
   where not exists (select 1 from salle_appareils a where a.salle_id = p_salle and a.lettre = l) order by l limit 1;
  if v_lettre is null then
    -- Toutes prises : l'appareil vu il y a le plus longtemps rend la sienne.
    delete from salle_appareils where salle_id = p_salle and lettre = (
      select lettre from salle_appareils where salle_id = p_salle order by vu_le, lettre limit 1) returning lettre into v_lettre;
  end if;
  insert into salle_appareils (salle_id, appareil, lettre) values (p_salle, p_appareil, v_lettre);
  return v_lettre;
end;
$$;
revoke execute on function salle_lettre_appareil(uuid, uuid) from public, anon;
grant execute on function salle_lettre_appareil(uuid, uuid) to authenticated;
