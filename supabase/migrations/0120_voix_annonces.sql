-- Docteur 224 — Voix des annonces de la salle d'attente
--
-- Une VOIX est un jeu de sons dans une langue : « Ticket 1 » à « Ticket 99 » et
-- « Cabinet 1 » à « Cabinet 20 ». La plateforme en publie une au plus par
-- langue, valable pour toutes les salles. Chaque salle garde le choix de ses
-- langues (`salles_attente.langues`).
--
-- Un son d'ESSAI vient d'un compte ElevenLabs gratuit, dont la licence interdit
-- l'usage commercial : la base refuse de le publier.
--
-- Le fichier porte le nom de son empreinte : un son refait change d'adresse, et
-- la TV ne garde jamais l'ancien. Deux voix peuvent partager un fichier ; les
-- fonctions rendent les empreintes dont plus aucune voix ne se sert, et la
-- route serveur les efface du stockage.
--
-- Une langue peut être DÉSACTIVÉE pour toute la plateforme : elle n'est plus
-- proposée dans les réglages des salles, ni annoncée. Le choix des salles n'est
-- pas effacé : il revient si la langue est réactivée.
--
-- Tables et bucket SANS policy (sauf la lecture des langues), comme le chatbot : tout passe par les routes
-- d'administration, qui vérifient la permission « parametres ».
--
-- Additive et rejouable sans casse. Aucune table existante n'est touchée.

create table if not exists voix_annonces (
  id uuid primary key default gen_random_uuid(),
  langue text not null check (langue in ('fr', 'sus', 'ff', 'man')),
  nom text not null check (char_length(btrim(nom)) between 1 and 60),
  publiee boolean not null default false,
  /** La voix ElevenLabs employée, pour refaire un son avec la même. */
  modele_id text check (char_length(modele_id) <= 60),
  modele_nom text check (char_length(modele_nom) <= 120),
  cree_le timestamptz not null default now(),
  cree_par uuid references utilisateurs(id) on delete set null
);
create unique index if not exists voix_annonces_une_publiee on voix_annonces (langue) where publiee;

create table if not exists voix_sons (
  voix_id uuid not null references voix_annonces(id) on delete cascade,
  son text not null check (son ~ '^(ticket-(0[1-9]|[1-9][0-9])|cabinet-(0[1-9]|1[0-9]|20))$'),
  empreinte text not null check (empreinte ~ '^[0-9a-f]{40}$'),
  essai boolean not null default false,
  maj_le timestamptz not null default now(),
  primary key (voix_id, son)
);
create index if not exists voix_sons_empreinte on voix_sons (empreinte);

create table if not exists voix_langues (
  langue text primary key check (langue in ('fr', 'sus', 'ff', 'man')),
  active boolean not null default true
);
insert into voix_langues (langue) values ('fr'), ('sus'), ('ff'), ('man') on conflict (langue) do nothing;
alter table voix_langues enable row level security;
revoke all on voix_langues from anon, authenticated;
grant select on voix_langues to authenticated;
drop policy if exists voix_langues_lecture on voix_langues;
create policy voix_langues_lecture on voix_langues for select to authenticated using (true);

alter table voix_annonces enable row level security;
alter table voix_sons enable row level security;
revoke all on voix_annonces, voix_sons from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voix-annonces', 'voix-annonces', false, 524288, array['audio/mpeg'])
on conflict (id) do nothing;

/** Range un son dans une voix. Rend l'empreinte remplacée, si plus rien ne s'en sert. */
create or replace function voix_poser_son(p_voix uuid, p_son text, p_empreinte text, p_essai boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  v voix_annonces;
  v_avant text;
begin
  -- Le verrou empêche une publication entre la vérification et l'écriture.
  select * into v from voix_annonces where id = p_voix for update;
  if v.id is null then
    raise exception 'Cette voix n''existe plus.' using errcode = 'P0002';
  end if;
  if v.publiee and p_essai then
    raise exception 'Un son d''essai ne peut pas entrer dans une voix publiée.' using errcode = 'check_violation';
  end if;
  select empreinte into v_avant from voix_sons where voix_id = p_voix and son = p_son;
  insert into voix_sons (voix_id, son, empreinte, essai) values (p_voix, p_son, p_empreinte, p_essai)
  on conflict (voix_id, son) do update set empreinte = excluded.empreinte, essai = excluded.essai, maj_le = now();
  if v_avant is null or exists (select 1 from voix_sons where empreinte = v_avant) then return null; end if;
  return v_avant;
end;
$$;

/** Retire un son, ou toute la voix si `p_son` est nul. Rend les empreintes devenues inutiles. */
create or replace function voix_retirer(p_voix uuid, p_son text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v voix_annonces;
  v_avant text[];
begin
  select * into v from voix_annonces where id = p_voix for update;
  if v.id is null then
    raise exception 'Cette voix n''existe plus.' using errcode = 'P0002';
  end if;
  if p_son is null and v.publiee then
    raise exception 'Retirez d''abord cette voix des TV.' using errcode = 'check_violation';
  end if;
  select array_agg(distinct empreinte) into v_avant
    from voix_sons where voix_id = p_voix and (p_son is null or son = p_son);
  if p_son is null then delete from voix_annonces where id = p_voix;
  else delete from voix_sons where voix_id = p_voix and son = p_son;
  end if;
  return (select coalesce(jsonb_agg(e), '[]') from unnest(v_avant) e
           where not exists (select 1 from voix_sons s where s.empreinte = e));
end;
$$;

/** Publie une voix à la place de celle de sa langue, ou la retire des TV. */
create or replace function voix_publier(p_voix uuid, p_publier boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v voix_annonces;
begin
  -- Deux publications simultanées dans une langue se suivent.
  perform pg_advisory_xact_lock(hashtext('voix_publier'));
  select * into v from voix_annonces where id = p_voix for update;
  if v.id is null then
    raise exception 'Cette voix n''existe plus.' using errcode = 'P0002';
  end if;
  if p_publier then
    if not exists (select 1 from voix_sons where voix_id = p_voix) then
      raise exception 'Cette voix n''a encore aucun son.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from voix_sons where voix_id = p_voix and essai) then
      raise exception 'Cette voix contient des sons d''essai : ils ne peuvent pas être publiés.' using errcode = 'check_violation';
    end if;
    update voix_annonces set publiee = false where langue = v.langue and publiee and id <> p_voix;
  end if;
  update voix_annonces set publiee = p_publier where id = p_voix;
end;
$$;

/** Propose ou non une langue aux salles. Il en reste toujours une. */
create or replace function voix_regler_langue(p_langue text, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from voix_langues for update;
  update voix_langues set active = p_active where langue = p_langue;
  if not found then raise exception 'Langue inconnue.' using errcode = 'P0002'; end if;
  if not exists (select 1 from voix_langues where active) then
    raise exception 'Gardez au moins une langue active.' using errcode = 'check_violation';
  end if;
end;
$$;

revoke execute on function voix_regler_langue(text, boolean) from public, anon, authenticated;
grant execute on function voix_regler_langue(text, boolean) to service_role;
revoke execute on function voix_poser_son(uuid, text, text, boolean) from public, anon, authenticated;
revoke execute on function voix_retirer(uuid, text) from public, anon, authenticated;
revoke execute on function voix_publier(uuid, boolean) from public, anon, authenticated;
grant execute on function voix_poser_son(uuid, text, text, boolean) to service_role;
grant execute on function voix_retirer(uuid, text) to service_role;
grant execute on function voix_publier(uuid, boolean) to service_role;
grant select, insert, update, delete on voix_annonces, voix_sons, voix_langues to service_role;
