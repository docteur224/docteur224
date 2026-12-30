-- 0112 : salle d'attente, le socle (tables, colonnes, droits)
--
-- Rien d'existant n'est supprimé ni renommé. Toute salle naît désactivée :
-- tant qu'elle l'est, aucun écran ne change de comportement.
--
-- 1. Une assistante peut servir plusieurs médecins. `assistants` reste le lien
--    avec le médecin PRINCIPAL, lu par 20 policies et 12 fonctions : on n'y
--    touche pas. `assistant_medecins` ne porte que les liens EN PLUS. Un même
--    lien n'est donc jamais écrit à deux endroits.
-- 2. Une salle appartient à un établissement, ou à un médecin indépendant qui
--    peut la partager avec des confrères.
-- 3. `rendez_vous` garde un seul statut, partagé par toutes les pages.

/* ================= 1. Une assistante, plusieurs médecins ================= */

alter table assistants
  add column if not exists peut_transferer boolean not null default false,
  add column if not exists peut_gerer_tv boolean not null default false;

create table if not exists assistant_medecins (
  assistant_id uuid not null references assistants (id) on delete cascade,
  medecin_id uuid not null references medecins (id) on delete cascade,
  statut text not null default 'invite' check (statut in ('invite', 'accepte')),
  peut_voir_agenda boolean not null default false,
  peut_confirmer_annuler boolean not null default false,
  peut_reprogrammer boolean not null default false,
  peut_creer_rdv boolean not null default false,
  peut_messagerie boolean not null default false,
  peut_gerer_creneaux boolean not null default false,
  peut_transferer boolean not null default false,
  peut_gerer_tv boolean not null default false,
  invite_le timestamptz not null default now(),
  accepte_le timestamptz,
  primary key (assistant_id, medecin_id)
);
create index if not exists idx_assistant_medecins_medecin on assistant_medecins (medecin_id);
alter table assistant_medecins enable row level security;
revoke all on assistant_medecins from anon, authenticated;
grant select on assistant_medecins to authenticated;
create policy sel_assistant_medecins on assistant_medecins for select to authenticated
  using (assistant_id = auth.uid() or medecin_id = auth.uid() or est_admin());

/*
 * LA question des droits de la salle d'attente : ce compte peut-il faire ce
 * geste pour ce médecin ? Le médecin pour lui-même, l'assistante selon la
 * permission que CE médecin lui a donnée. Un anonyme n'obtient jamais `true`.
 */
create or replace function droit_sur_medecin(p_medecin uuid, p_permission text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    compte_actif() and p_permission like 'peut\_%' and (
      (p_medecin = auth.uid()
        and exists (select 1 from medecins m where m.id = p_medecin and m.statut = 'valide'))
      or exists (
        select 1 from assistants a
        where a.id = auth.uid() and a.medecin_id = p_medecin
          and (to_jsonb(a) ->> p_permission)::boolean)
      or exists (
        select 1 from assistant_medecins l
        where l.assistant_id = auth.uid() and l.medecin_id = p_medecin
          and l.statut = 'accepte' and (to_jsonb(l) ->> p_permission)::boolean)
    ), false);
$$;

-- Une place de la formule est prise dès l'invitation : l'acceptation ne peut
-- donc plus échouer faute de place.
create or replace function assistants_utilises_du_medecin(p_medecin uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer
    from (
      select a.id from assistants a where a.medecin_id = p_medecin
      union
      select l.assistant_id from assistant_medecins l where l.medecin_id = p_medecin
    ) e
    join utilisateurs u on u.id = e.id
   where u.statut <> 'supprime';
$$;

drop trigger if exists trg_quota_assistant_medecins on assistant_medecins;
create trigger trg_quota_assistant_medecins
  before insert or update of medecin_id on assistant_medecins
  for each row execute function verifier_quota_assistants();

/** Lit les permissions d'un objet JSON, refusées par défaut. */
create or replace function lire_permissions_assistante(p jsonb) returns assistant_medecins
language sql immutable set search_path = public as $$
  select jsonb_populate_record(null::assistant_medecins, jsonb_build_object(
    'peut_voir_agenda', coalesce((p ->> 'peut_voir_agenda')::boolean, false),
    'peut_confirmer_annuler', coalesce((p ->> 'peut_confirmer_annuler')::boolean, false),
    'peut_reprogrammer', coalesce((p ->> 'peut_reprogrammer')::boolean, false),
    'peut_creer_rdv', coalesce((p ->> 'peut_creer_rdv')::boolean, false),
    'peut_messagerie', coalesce((p ->> 'peut_messagerie')::boolean, false),
    'peut_gerer_creneaux', coalesce((p ->> 'peut_gerer_creneaux')::boolean, false),
    'peut_transferer', coalesce((p ->> 'peut_transferer')::boolean, false),
    'peut_gerer_tv', coalesce((p ->> 'peut_gerer_tv')::boolean, false)));
$$;

create or replace function exiger_medecin() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if not compte_actif() or not exists (
    select 1 from medecins m where m.id = auth.uid() and m.statut = 'valide'
  ) then
    raise exception 'Réservé au médecin.' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

/** Un médecin invite une assistante qui a déjà un compte. Elle doit accepter. */
create or replace function inviter_assistante(p_email text, p_permissions jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_medecin uuid := exiger_medecin();
  v_assistante uuid;
  v_principal uuid;
  d assistant_medecins := lire_permissions_assistante(p_permissions);
begin
  select a.id, a.medecin_id into v_assistante, v_principal
    from assistants a join utilisateurs u on u.id = a.id
   where lower(u.email) = lower(btrim(p_email)) and u.statut = 'actif';
  if v_assistante is null then
    raise exception 'Aucun compte assistant(e) actif avec cette adresse.' using errcode = 'check_violation';
  end if;
  if v_principal = v_medecin
     or exists (select 1 from assistant_medecins l where l.assistant_id = v_assistante and l.medecin_id = v_medecin) then
    raise exception 'Cette personne fait déjà partie de votre équipe, ou une invitation l''attend.'
      using errcode = 'check_violation';
  end if;
  insert into assistant_medecins (
    assistant_id, medecin_id, peut_voir_agenda, peut_confirmer_annuler, peut_reprogrammer,
    peut_creer_rdv, peut_messagerie, peut_gerer_creneaux, peut_transferer, peut_gerer_tv)
  values (v_assistante, v_medecin, d.peut_voir_agenda, d.peut_confirmer_annuler, d.peut_reprogrammer,
    d.peut_creer_rdv, d.peut_messagerie, d.peut_gerer_creneaux, d.peut_transferer, d.peut_gerer_tv);
  perform ecrire_audit('A invité un(e) assistant(e)', 'assistant', v_assistante, null);
  return v_assistante;
end;
$$;

create or replace function repondre_invitation_medecin(p_medecin uuid, p_accepter boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not compte_actif() then
    raise exception 'Connectez-vous.' using errcode = '42501';
  end if;
  if p_accepter then
    update assistant_medecins set statut = 'accepte', accepte_le = now()
     where assistant_id = auth.uid() and medecin_id = p_medecin and statut = 'invite';
  else
    delete from assistant_medecins
     where assistant_id = auth.uid() and medecin_id = p_medecin and statut = 'invite';
  end if;
  if not found then
    raise exception 'Cette invitation n''existe plus.' using errcode = 'check_violation';
  end if;
end;
$$;

/** Les permissions d'un lien en plus. Celles du lien principal restent dans `assistants`. */
create or replace function regler_permissions_assistante(p_assistante uuid, p_permissions jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_medecin uuid := exiger_medecin();
  d assistant_medecins := lire_permissions_assistante(p_permissions);
begin
  update assistant_medecins set
    peut_voir_agenda = d.peut_voir_agenda, peut_confirmer_annuler = d.peut_confirmer_annuler,
    peut_reprogrammer = d.peut_reprogrammer, peut_creer_rdv = d.peut_creer_rdv,
    peut_messagerie = d.peut_messagerie, peut_gerer_creneaux = d.peut_gerer_creneaux,
    peut_transferer = d.peut_transferer, peut_gerer_tv = d.peut_gerer_tv
   where assistant_id = p_assistante and medecin_id = v_medecin;
  if not found then
    raise exception 'Cette personne ne fait pas partie de votre équipe.' using errcode = '42501';
  end if;
  perform ecrire_audit('A modifié les permissions d''un(e) assistant(e)', 'assistant', p_assistante, null);
end;
$$;

/*
 * Un médecin se sépare d'une assistante, sans la retirer aux autres.
 * S'il était son médecin principal, le plus ancien des autres le devient.
 * Rend `false` quand il ne lui reste aucun médecin : la fermeture du compte
 * suit alors le chemin habituel.
 */
create or replace function retirer_assistante(p_assistante uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_medecin uuid := exiger_medecin();
  l assistant_medecins;
begin
  delete from assistant_medecins where assistant_id = p_assistante and medecin_id = v_medecin;
  if found then
    perform ecrire_audit('A retiré un(e) assistant(e) de son équipe', 'assistant', p_assistante, null);
    return true;
  end if;
  perform 1 from assistants where id = p_assistante and medecin_id = v_medecin for update;
  if not found then
    raise exception 'Cette personne ne fait pas partie de votre équipe.' using errcode = '42501';
  end if;
  select * into l from assistant_medecins
   where assistant_id = p_assistante and statut = 'accepte' order by accepte_le limit 1;
  if not found then
    return false;
  end if;
  -- Le lien est retiré AVANT la bascule : sinon la personne occuperait deux
  -- places chez le même médecin le temps du contrôle de quota.
  delete from assistant_medecins where assistant_id = p_assistante and medecin_id = l.medecin_id;
  update assistants set
    medecin_id = l.medecin_id,
    peut_voir_agenda = l.peut_voir_agenda, peut_confirmer_annuler = l.peut_confirmer_annuler,
    peut_reprogrammer = l.peut_reprogrammer, peut_creer_rdv = l.peut_creer_rdv,
    peut_messagerie = l.peut_messagerie, peut_gerer_creneaux = l.peut_gerer_creneaux,
    peut_transferer = l.peut_transferer, peut_gerer_tv = l.peut_gerer_tv
   where id = p_assistante;
  perform ecrire_audit('A retiré un(e) assistant(e) de son équipe', 'assistant', p_assistante, null);
  return true;
end;
$$;

-- Supprimer la ligne principale effacerait en cascade les liens des AUTRES
-- médecins : on passe par `retirer_assistante`, sauf si le compte est fermé.
create or replace function garde_suppression_assistant() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from assistant_medecins l where l.assistant_id = old.id and l.statut = 'accepte')
     and exists (select 1 from utilisateurs u where u.id = old.id and u.statut <> 'supprime') then
    raise exception 'Cette personne assiste aussi un autre médecin : retirez-la de votre équipe sans fermer son compte.'
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;
drop trigger if exists assistants_garde_suppression on assistants;
create trigger assistants_garde_suppression before delete on assistants
  for each row execute function garde_suppression_assistant();

/** Tous les médecins de l'assistante connectée, invitations comprises. */
create or replace function mes_medecins() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x ->> 'statut', x ->> 'nom'), '[]') from (
    select jsonb_build_object('id', a.medecin_id, 'nom', nom_medecin(a.medecin_id), 'principal', true,
             'statut', 'accepte', 'droits', to_jsonb(a) - 'id' - 'medecin_id') x
      from assistants a where a.id = auth.uid()
    union all
    select jsonb_build_object('id', l.medecin_id, 'nom', nom_medecin(l.medecin_id), 'principal', false,
             'statut', l.statut,
             'droits', to_jsonb(l) - 'assistant_id' - 'medecin_id' - 'statut' - 'invite_le' - 'accepte_le')
      from assistant_medecins l where l.assistant_id = auth.uid()
  ) t;
$$;

/* ============================ 2. Les salles ============================ */

create table if not exists salles_attente (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid unique references etablissements (id) on delete cascade,
  proprietaire_id uuid unique references medecins (id) on delete cascade,
  nom text not null check (length(btrim(nom)) between 2 and 80),
  active boolean not null default false,
  retard_min smallint not null default 15 check (retard_min between 5 and 120),
  attente_surveiller_min smallint not null default 20 check (attente_surveiller_min between 5 and 240),
  attente_longue_min smallint not null default 40,
  tv_numero_seul boolean not null default false,
  langues text[] not null default '{fr}'
    check (cardinality(langues) >= 1 and langues <@ array['fr', 'sus', 'ff', 'man']),
  cree_le timestamptz not null default now(),
  constraint salle_un_responsable check (num_nonnulls(etablissement_id, proprietaire_id) = 1),
  constraint salle_seuils check (attente_longue_min > attente_surveiller_min and attente_longue_min <= 480)
);

create table if not exists salle_medecins (
  salle_id uuid not null references salles_attente (id) on delete cascade,
  medecin_id uuid not null references medecins (id) on delete cascade,
  statut text not null default 'accepte' check (statut in ('invite', 'accepte')),
  cabinet smallint check (cabinet between 1 and 20),
  utilise_tv boolean not null default true,
  ordre text not null default 'rdv' check (ordre in ('rdv', 'arrivee')),
  primary key (salle_id, medecin_id)
);
create unique index if not exists uniq_salle_du_medecin on salle_medecins (medecin_id) where statut = 'accepte';

/** La salle d'un médecin : celle de son établissement, sinon la sienne ou celle qu'il partage. */
create or replace function salle_du_medecin(p_medecin uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case
    when m.etablissement_id is not null
      then (select s.id from salles_attente s where s.etablissement_id = m.etablissement_id)
    else (select s.id from salle_medecins sm join salles_attente s on s.id = sm.salle_id
           where sm.medecin_id = m.id and sm.statut = 'accepte' and s.proprietaire_id is not null)
  end
  from medecins m where m.id = p_medecin;
$$;

create or replace function salle_active_du_medecin(p_medecin uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select s.id from salles_attente s where s.id = salle_du_medecin(p_medecin) and s.active;
$$;

create or replace function salle_administrable(p_salle uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select compte_actif() and exists (
    select 1 from salles_attente s
    left join etablissements e on e.id = s.etablissement_id
    where s.id = p_salle and (s.proprietaire_id = auth.uid() or e.gestionnaire_id = auth.uid()));
$$;

create or replace function salle_visible(p_salle uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select compte_actif() and (
    salle_administrable(p_salle)
    or salle_du_medecin(auth.uid()) = p_salle
    or exists (select 1 from salle_medecins sm where sm.salle_id = p_salle and sm.medecin_id = auth.uid())
    or exists (select 1 from assistants a where a.id = auth.uid() and salle_du_medecin(a.medecin_id) = p_salle)
    or exists (select 1 from assistant_medecins l
                where l.assistant_id = auth.uid() and l.statut = 'accepte'
                  and salle_du_medecin(l.medecin_id) = p_salle));
$$;

alter table salles_attente enable row level security;
alter table salle_medecins enable row level security;
revoke all on salles_attente, salle_medecins from anon, authenticated;
grant select on salles_attente, salle_medecins to authenticated;
create policy sel_salles on salles_attente for select to authenticated using (salle_visible(id) or est_admin());
create policy sel_salle_medecins on salle_medecins for select to authenticated using (salle_visible(salle_id) or est_admin());

/** Crée la salle au premier réglage, puis la modifie. Champs absents : inchangés. */
create or replace function enregistrer_salle(p_reglages jsonb, p_etablissement uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_salle uuid;
  v_nom text := nullif(btrim(coalesce(p_reglages ->> 'nom', '')), '');
begin
  if p_etablissement is not null then
    if not compte_actif() or not exists (
      select 1 from etablissements e where e.id = p_etablissement and e.gestionnaire_id = auth.uid()
    ) then
      raise exception 'Réservé au gestionnaire de l''établissement.' using errcode = '42501';
    end if;
    insert into salles_attente (etablissement_id, nom)
      select e.id, left(coalesce(v_nom, e.nom), 80) from etablissements e where e.id = p_etablissement
      on conflict (etablissement_id) do nothing;
    select id into v_salle from salles_attente where etablissement_id = p_etablissement;
  else
    perform exiger_medecin();
    if exists (select 1 from medecins m where m.id = auth.uid() and m.etablissement_id is not null) then
      raise exception 'La salle d''attente se règle avec le gestionnaire de votre établissement.' using errcode = '42501';
    end if;
    if exists (
      select 1 from salle_medecins sm join salles_attente s on s.id = sm.salle_id
      where sm.medecin_id = auth.uid() and sm.statut = 'accepte'
        and s.proprietaire_id is distinct from auth.uid() and s.proprietaire_id is not null
    ) then
      raise exception 'Vous partagez la salle d''un confrère : quittez-la pour ouvrir la vôtre.' using errcode = 'check_violation';
    end if;
    insert into salles_attente (proprietaire_id, nom)
      values (auth.uid(), left(coalesce(v_nom, 'Cabinet ' || nom_medecin(auth.uid())), 80))
      on conflict (proprietaire_id) do nothing;
    select id into v_salle from salles_attente where proprietaire_id = auth.uid();
    delete from salle_medecins sm using salles_attente s
     where sm.medecin_id = auth.uid() and sm.statut = 'accepte' and s.id = sm.salle_id and s.etablissement_id is not null;
    insert into salle_medecins (salle_id, medecin_id) values (v_salle, auth.uid())
      on conflict (salle_id, medecin_id) do nothing;
  end if;

  update salles_attente set
    nom = coalesce(v_nom, nom),
    active = coalesce((p_reglages ->> 'active')::boolean, active),
    retard_min = coalesce((p_reglages ->> 'retard_min')::smallint, retard_min),
    attente_surveiller_min = coalesce((p_reglages ->> 'attente_surveiller_min')::smallint, attente_surveiller_min),
    attente_longue_min = coalesce((p_reglages ->> 'attente_longue_min')::smallint, attente_longue_min),
    tv_numero_seul = coalesce((p_reglages ->> 'tv_numero_seul')::boolean, tv_numero_seul),
    -- Toujours dans le même ordre : français, soussou, poular, malinké.
    langues = case when p_reglages ? 'langues' then array(
        select l from unnest(array['fr', 'sus', 'ff', 'man']) with ordinality u(l, n)
        where p_reglages -> 'langues' ? l order by n)
      else langues end
   where id = v_salle;
  return v_salle;
end;
$$;

/** Cabinet, TV et ordre de la file d'un médecin. */
create or replace function regler_medecin_salle(
  p_medecin uuid, p_cabinet smallint default null, p_utilise_tv boolean default null, p_ordre text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare v_salle uuid := salle_du_medecin(p_medecin);
begin
  if v_salle is null
     or not (salle_administrable(v_salle) or droit_sur_medecin(p_medecin, 'peut_confirmer_annuler')) then
    raise exception 'Vous ne pouvez pas régler la salle de ce médecin.' using errcode = '42501';
  end if;
  -- Un médecin qui change d'établissement change de salle : l'ancien réglage part.
  delete from salle_medecins where medecin_id = p_medecin and statut = 'accepte' and salle_id <> v_salle;
  insert into salle_medecins (salle_id, medecin_id, cabinet, utilise_tv, ordre)
  values (v_salle, p_medecin, p_cabinet, coalesce(p_utilise_tv, true), coalesce(p_ordre, 'rdv'))
  on conflict (salle_id, medecin_id) do update set
    cabinet = coalesce(excluded.cabinet, salle_medecins.cabinet),
    utilise_tv = coalesce(p_utilise_tv, salle_medecins.utilise_tv),
    ordre = coalesce(p_ordre, salle_medecins.ordre);
end;
$$;

/** Un indépendant invite un confrère indépendant à partager sa salle. */
create or replace function inviter_confrere_salle(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_salle uuid;
  v_confrere uuid;
begin
  perform exiger_medecin();
  select id into v_salle from salles_attente where proprietaire_id = auth.uid();
  if v_salle is null then
    raise exception 'Ouvrez d''abord votre salle d''attente.' using errcode = 'check_violation';
  end if;
  select m.id into v_confrere from medecins m join utilisateurs u on u.id = m.id
   where lower(u.email) = lower(btrim(p_email)) and m.statut = 'valide' and u.statut = 'actif'
     and m.etablissement_id is null and m.id <> auth.uid();
  if v_confrere is null then
    raise exception 'Aucun médecin indépendant avec cette adresse.' using errcode = 'check_violation';
  end if;
  insert into salle_medecins (salle_id, medecin_id, statut) values (v_salle, v_confrere, 'invite')
    on conflict (salle_id, medecin_id) do nothing;
end;
$$;

create or replace function repondre_invitation_salle(p_salle uuid, p_accepter boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exiger_medecin();
  if not exists (select 1 from salle_medecins where salle_id = p_salle and medecin_id = auth.uid() and statut = 'invite') then
    raise exception 'Cette invitation n''existe plus.' using errcode = 'check_violation';
  end if;
  if not p_accepter then
    delete from salle_medecins where salle_id = p_salle and medecin_id = auth.uid();
    return;
  end if;
  if exists (
    select 1 from salles_attente s join salle_medecins sm on sm.salle_id = s.id
    where s.proprietaire_id = auth.uid() and sm.medecin_id <> auth.uid() and sm.statut = 'accepte'
  ) then
    raise exception 'Des confrères partagent votre salle : retirez-les avant de rejoindre celle-ci.' using errcode = 'check_violation';
  end if;
  update salles_attente set active = false where proprietaire_id = auth.uid();
  delete from salle_medecins where medecin_id = auth.uid() and statut = 'accepte';
  update salle_medecins set statut = 'accepte' where salle_id = p_salle and medecin_id = auth.uid();
end;
$$;

/** Le confrère s'en va, ou le propriétaire le retire. Le propriétaire, lui, reste. */
create or replace function quitter_salle(p_medecin uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform exiger_medecin();
  delete from salle_medecins sm using salles_attente s
   where s.id = sm.salle_id and sm.medecin_id = p_medecin
     and s.proprietaire_id is not null and s.proprietaire_id <> p_medecin
     and auth.uid() in (p_medecin, s.proprietaire_id);
  if not found then
    raise exception 'Ce médecin ne peut pas être retiré de la salle.' using errcode = '42501';
  end if;
end;
$$;

/* ======================== 3. Le rendez-vous ======================== */

alter table rendez_vous
  add column if not exists salle_id uuid references salles_attente (id) on delete set null,
  add column if not exists ticket text,
  add column if not exists arrive_a timestamptz,
  add column if not exists appele_a timestamptz,
  add column if not exists entre_a timestamptz,
  add column if not exists termine_a timestamptz,
  add column if not exists nb_appels smallint not null default 0,
  add column if not exists renvoye_fin_a timestamptz,
  add column if not exists position_manuelle numeric,
  add column if not exists heure_initiale time,
  add column if not exists medecin_origine_id uuid references medecins (id) on delete set null,
  add column if not exists occupe_creneau boolean not null default true,
  add column if not exists sans_rendez_vous boolean not null default false,
  add column if not exists version integer not null default 1;

comment on column rendez_vous.occupe_creneau is
  'Faux pour un patient reçu sans rendez-vous, ou transféré sur une heure déjà prise : il est dans la file sans réserver le créneau.';
comment on column rendez_vous.heure_initiale is 'Heure d''origine d''un rendez-vous décalé dans la même journée (mention « Décalé »).';

create unique index if not exists uniq_ticket_du_jour on rendez_vous (salle_id, date, ticket) where ticket is not null;
create unique index if not exists uniq_rdv_appele on rendez_vous (medecin_id, date) where statut = 'appele';
create unique index if not exists uniq_rdv_en_consultation on rendez_vous (medecin_id, date) where statut = 'en_consultation';

/** Les gestes d'une même salle passent à tour de rôle : tickets, appel unique, remplacements. */
create or replace function salle_verrou(p_salle uuid) returns void
language sql security definer set search_path = public as $$
  select pg_advisory_xact_lock(hashtext('salle_attente'), hashtext(p_salle::text));
$$;

create or replace function salle_prochain_ticket(p_salle uuid, p_date date) returns text
language sql stable security definer set search_path = public as $$
  select case when n < 100 then lpad(n::text, 2, '0') else n::text end
  from (select coalesce(max(ticket::int) filter (where ticket ~ '^[0-9]+$'), 0) + 1 as n
          from rendez_vous where salle_id = p_salle and date = p_date) t;
$$;

/*
 * Ces colonnes n'appartiennent pas au navigateur. Un patient peut écrire sur
 * son propre rendez-vous : sans cette garde, `occupe_creneau = false` lui
 * suffirait pour contourner l'anti-doublon.
 *
 * Le nom compte : les déclencheurs passent par ordre alphabétique, et celui-ci
 * doit précéder `rdv_creneau_ouvert`.
 */
create or replace function garde_colonnes_salle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null
     or coalesce(current_setting('docteur224.salle_attente', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.salle_id := null; new.ticket := null; new.arrive_a := null; new.appele_a := null;
    new.entre_a := null; new.termine_a := null; new.nb_appels := 0; new.renvoye_fin_a := null;
    new.position_manuelle := null; new.heure_initiale := null; new.medecin_origine_id := null;
    new.occupe_creneau := true; new.sans_rendez_vous := false; new.version := 1;
  else
    new.salle_id := old.salle_id; new.ticket := old.ticket; new.arrive_a := old.arrive_a;
    new.appele_a := old.appele_a; new.entre_a := old.entre_a; new.termine_a := old.termine_a;
    new.nb_appels := old.nb_appels; new.renvoye_fin_a := old.renvoye_fin_a;
    new.position_manuelle := old.position_manuelle; new.heure_initiale := old.heure_initiale;
    new.medecin_origine_id := old.medecin_origine_id; new.occupe_creneau := old.occupe_creneau;
    new.sans_rendez_vous := old.sans_rendez_vous;
  end if;
  return new;
end;
$$;
drop trigger if exists a_rdv_colonnes_salle on rendez_vous;
create trigger a_rdv_colonnes_salle before insert or update on rendez_vous
  for each row execute function garde_colonnes_salle();

/*
 * La page « Rendez-vous » et la salle d'attente disent la même chose. Un geste
 * fait hors de la salle (`qualifier_rdv`, un déplacement) remplit donc les
 * mêmes heures et le même ticket. Seulement pour aujourd'hui : pointer hier
 * après coup n'est pas une arrivée de maintenant.
 */
create or replace function tenir_salle_a_jour() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_salle uuid;
begin
  new.version := old.version + 1;
  if coalesce(current_setting('docteur224.salle_attente', true), '') = '1' then
    return new;
  end if;

  if new.date is distinct from old.date then
    new.heure_initiale := null;
    -- Un rendez-vous qui change de jour reprend un créneau plein.
    new.occupe_creneau := true;
  elsif new.heure is distinct from old.heure then
    new.occupe_creneau := true;
    if new.date = current_date then
      new.heure_initiale := coalesce(old.heure_initiale, old.heure);
    end if;
  end if;

  if new.statut is distinct from old.statut then
    if new.statut in ('present', 'honore') and new.date = current_date then
      new.arrive_a := coalesce(new.arrive_a, now());
    elsif new.statut in ('absent', 'confirme', 'en_attente') then
      new.arrive_a := null;
    end if;
    if new.statut = 'honore' and new.date = current_date then
      new.termine_a := coalesce(new.termine_a, now());
    elsif new.statut <> 'honore' then
      new.appele_a := null; new.entre_a := null; new.termine_a := null;
    end if;
    if new.statut = 'present' and new.date = current_date and new.ticket is null then
      v_salle := salle_active_du_medecin(new.medecin_id);
      if v_salle is not null then
        new.salle_id := v_salle;
        new.ticket := salle_prochain_ticket(v_salle, new.date);
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists rdv_salle_a_jour on rendez_vous;
create trigger rdv_salle_a_jour before update on rendez_vous
  for each row execute function tenir_salle_a_jour();

/* =================== 4. Transferts, journal, envois =================== */

create table if not exists rdv_transferts (
  id uuid primary key default gen_random_uuid(),
  rendez_vous_id uuid not null references rendez_vous (id) on delete cascade,
  de_medecin_id uuid not null references medecins (id) on delete cascade,
  vers_medecin_id uuid not null references medecins (id) on delete cascade,
  action_id uuid not null,
  fait_par uuid references utilisateurs (id) on delete set null,
  fait_le timestamptz not null default now(),
  annule_le timestamptz
);
create index if not exists idx_transferts_rdv on rdv_transferts (rendez_vous_id);
create index if not exists idx_transferts_de on rdv_transferts (de_medecin_id) where annule_le is null;
alter table rdv_transferts enable row level security;
revoke all on rdv_transferts from anon, authenticated;
grant select on rdv_transferts to authenticated;
create policy sel_transferts on rdv_transferts for select to authenticated
  using (de_medecin_id = auth.uid() or vers_medecin_id = auth.uid() or est_admin());

/*
 * Le journal. `action_id` naît sur l'appareil : le même geste envoyé deux fois
 * ne compte qu'une fois. Ni nom ni motif de consultation : seulement des
 * identifiants, des heures et des statuts.
 */
create table if not exists salle_journal (
  action_id uuid primary key,
  salle_id uuid references salles_attente (id) on delete set null,
  medecin_id uuid references medecins (id) on delete set null,
  rdv_ids uuid[] not null default '{}',
  auteur_id uuid references utilisateurs (id) on delete set null,
  type text not null,
  issue text not null check (issue in ('applique', 'deja', 'ignore', 'conflit')),
  hors_ligne boolean not null default false,
  clic_a timestamptz not null,
  recu_a timestamptz not null default now(),
  ancien jsonb not null default '[]',
  nouveau jsonb not null default '[]',
  resultat jsonb not null,
  resolu_le timestamptz,
  defait_le timestamptz
);
create index if not exists idx_salle_journal_rdv on salle_journal using gin (rdv_ids);
create index if not exists idx_salle_journal_medecin on salle_journal (medecin_id, clic_a);
alter table salle_journal enable row level security;
revoke all on salle_journal from anon, authenticated;
grant select on salle_journal to authenticated;
create policy sel_salle_journal on salle_journal for select to authenticated
  using (droit_sur_medecin(medecin_id, 'peut_voir_agenda') or est_admin());

/** Ce qu'il faudra dire au patient, 15 secondes plus tard, s'il n'y a pas eu d'annulation. */
create table if not exists salle_envois (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null,
  rendez_vous_id uuid not null references rendez_vous (id) on delete cascade,
  type text not null check (type in ('transfere', 'deplace', 'annule', 'absent')),
  programme_pour timestamptz not null,
  etat text not null default 'programme' check (etat in ('programme', 'envoye', 'annule')),
  traite_le timestamptz
);
create index if not exists idx_salle_envois_dus on salle_envois (programme_pour) where etat = 'programme';
create index if not exists idx_salle_envois_action on salle_envois (action_id);
alter table salle_envois enable row level security;
revoke all on salle_envois from anon, authenticated;

alter table absences
  add column if not exists declaree_salle boolean not null default false,
  add column if not exists declaree_par uuid references utilisateurs (id) on delete set null;

/* ======================= Droits d'exécution ======================= */

do $$
declare f text;
begin
  foreach f in array array[
    'lire_permissions_assistante(jsonb)', 'exiger_medecin()', 'garde_suppression_assistant()',
    'salle_verrou(uuid)', 'salle_prochain_ticket(uuid,date)', 'garde_colonnes_salle()', 'tenir_salle_a_jour()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'droit_sur_medecin(uuid,text)', 'inviter_assistante(text,jsonb)', 'repondre_invitation_medecin(uuid,boolean)',
    'regler_permissions_assistante(uuid,jsonb)', 'retirer_assistante(uuid)', 'mes_medecins()',
    'salle_du_medecin(uuid)', 'salle_active_du_medecin(uuid)', 'salle_administrable(uuid)', 'salle_visible(uuid)',
    'enregistrer_salle(jsonb,uuid)', 'regler_medecin_salle(uuid,smallint,boolean,text)',
    'inviter_confrere_salle(text)', 'repondre_invitation_salle(uuid,boolean)', 'quitter_salle(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
