-- 0119 : salle d'attente, fin de journée
--
--   · « Clôturer la journée » donne un statut final à chaque patient ;
--   · à minuit, un rendez-vous confirmé dont le patient n'est jamais arrivé
--     devient « Non honoré ». Sauf si l'accueil a connu une coupure ce jour-là,
--     signalée ou constatée, et sauf si le médecin était absent ;
--   · ce qui reste apparaît le lendemain, jamais clos tout seul ;
--   · le patient passé « Non honoré » à minuit est prévenu à 8 h, pas la nuit ;
--   · l'anonymisation du journal est prête, mais ÉTEINTE : sa durée attend
--     l'avis d'un juriste.
--
-- Une demande jamais confirmée n'est pas concernée : elle expire (0101), sans
-- absence. Une salle fermée non plus : rien ne change pour elle.
--
-- salle_journee part de sa version en service (0118). Rien n'est supprimé ni
-- renommé. La tâche de nuit est portée par la vidange de chaque minute, comme
-- l'expiration des demandes : un passage manqué est rattrapé au suivant.

/* ======================= 1. Ce qu'il faut retenir ======================= */

-- Les jours d'avant l'ouverture de la salle ne regardent pas la tâche de nuit.
alter table salles_attente add column if not exists ouverte_le timestamptz;
update salles_attente set ouverte_le = now() where active and ouverte_le is null;

create or replace function noter_ouverture_salle() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then new.ouverte_le := now(); end if;
  return new;
end;
$$;
drop trigger if exists salle_ouverture on salles_attente;
create trigger salle_ouverture before insert or update of active on salles_attente
  for each row execute function noter_ouverture_salle();

/** Quand l'accueil d'un médecin était connecté. Ni compte, ni appareil : des intervalles. */
create table if not exists salle_presences (
  medecin_id uuid not null references medecins (id) on delete cascade,
  debut timestamptz not null,
  fin timestamptz not null,
  primary key (medecin_id, debut),
  constraint salle_presence_ordonnee check (fin >= debut)
);
/** « Il y a eu une coupure aujourd'hui », coché à l'accueil. */
create table if not exists salle_coupures (
  salle_id uuid not null references salles_attente (id) on delete cascade,
  date date not null,
  signalee_par uuid references utilisateurs (id) on delete set null,
  signalee_le timestamptz not null default now(),
  primary key (salle_id, date)
);
/** Ce que la nuit a fait de chaque journée. Une ligne par médecin : jamais deux passages. */
create table if not exists salle_nuits (
  medecin_id uuid not null references medecins (id) on delete cascade,
  date date not null,
  salle_id uuid references salles_attente (id) on delete set null,
  issue text not null check (issue in ('applique', 'signalee', 'constatee')),
  passes integer not null default 0,
  traitee_le timestamptz not null default now(),
  primary key (medecin_id, date)
);
/** Durées de conservation, en mois. Vide : rien n'est effacé. */
create table if not exists salle_conservation (
  id smallint primary key default 1 check (id = 1),
  journal_mois smallint check (journal_mois between 1 and 120),
  sms_mois smallint check (sms_mois between 1 and 120)
);
insert into salle_conservation (id) values (1) on conflict (id) do nothing;

alter table salle_presences enable row level security;
alter table salle_coupures enable row level security;
alter table salle_nuits enable row level security;
alter table salle_conservation enable row level security;
revoke all on salle_presences, salle_coupures, salle_nuits, salle_conservation from anon, authenticated;

/* ======================= 2. L'accueil est-il connecté ? ======================= */

/*
 * Envoyée toutes les 5 minutes par une page ouverte. Vaut pour les médecins dont
 * cette personne gère les statuts. Un médecin qui a une assistante ne compte pas
 * pour lui-même : son téléphone ne dit pas que l'accueil a du courant.
 */
create or replace function salle_presence() returns void
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  if auth.uid() is null or not compte_actif() then
    raise exception 'Connectez-vous.' using errcode = '42501';
  end if;
  for m in
    select t.x from (
      select auth.uid() x union select a.medecin_id from assistants a where a.id = auth.uid()
      union select l.medecin_id from assistant_medecins l where l.assistant_id = auth.uid() and l.statut = 'accepte') t
     where droit_sur_medecin(t.x, 'peut_confirmer_annuler') and salle_active_du_medecin(t.x) is not null
       and (t.x <> auth.uid()
         or not exists (select 1 from assistants a where a.medecin_id = t.x and a.peut_confirmer_annuler)
        and not exists (select 1 from assistant_medecins l where l.medecin_id = t.x and l.statut = 'accepte' and l.peut_confirmer_annuler))
     order by 1
  loop
    -- Deux appareils au même instant : la fin ne recule jamais.
    update salle_presences p set fin = greatest(p.fin, now())
     where p.medecin_id = m and p.fin >= now() - interval '10 minutes'
       and p.debut = (select max(d.debut) from salle_presences d where d.medecin_id = m);
    if not found then
      insert into salle_presences (medecin_id, debut, fin) values (m, now(), now()) on conflict do nothing;
    end if;
  end loop;
end;
$$;

/*
 * La plus longue période sans accueil connecté, en minutes, pendant les horaires
 * de ce médecin. Sans horaires ce jour-là : du premier au dernier rendez-vous.
 */
create or replace function salle_coupure_min(p_medecin uuid, p_date date, p_jusqua timestamptz default now()) returns integer
language sql stable security definer set search_path = public as $$
  with ouvert as (
    select coalesce(
      (select range_agg(tstzrange((p_date + ht.heure_debut) at time zone 'UTC', (p_date + ht.heure_fin) at time zone 'UTC'))
         from horaires_types ht
        where ht.medecin_id = p_medecin and ht.jour_semaine = extract(dow from p_date)::int and ht.heure_fin > ht.heure_debut),
      (select tstzmultirange(tstzrange((p_date + min(rv.heure)) at time zone 'UTC', (p_date + max(rv.heure)) at time zone 'UTC' + interval '30 minutes'))
         from rendez_vous rv where rv.medecin_id = p_medecin and rv.date = p_date and rv.statut <> 'annule' having count(*) > 0),
      '{}'::tstzmultirange) h
  ), vu as (
    select coalesce(range_agg(tstzrange(p.debut, p.fin, '[]')), '{}'::tstzmultirange) v
      from salle_presences p where p.medecin_id = p_medecin
       and p.fin >= p_date::timestamp at time zone 'UTC' and p.debut < (p_date + 1)::timestamp at time zone 'UTC'
  )
  select coalesce(max(extract(epoch from upper(t) - lower(t)) / 60), 0)::integer
    from ouvert, vu, unnest(h * tstzmultirange(tstzrange(null, p_jusqua)) - v) t;
$$;

/** Pourquoi la règle de minuit ne s'applique pas ce jour-là. Vide : elle s'applique. */
create or replace function salle_coupure_du_jour(p_medecin uuid, p_date date) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from salle_coupures k where k.salle_id = salle_active_du_medecin(p_medecin) and k.date = p_date) then 'signalee'
    -- 30 minutes sans personne chez lui, ou à un autre accueil de la même salle resté ouvert ce jour-là.
    when salle_coupure_min(p_medecin, p_date) >= 30 or exists (
      select 1 from (select distinct p.medecin_id m from salle_presences p
                      where p.fin >= p_date::timestamp at time zone 'UTC' and p.debut < (p_date + 1)::timestamp at time zone 'UTC') x
       where x.m <> p_medecin and salle_active_du_medecin(x.m) = salle_active_du_medecin(p_medecin)
         and salle_coupure_min(x.m, p_date) >= 30) then 'constatee'
  end;
$$;

/* ======================= 3. Clôturer ======================= */

/*
 * Le statut final d'un patient, à la clôture ou les jours suivants. Plus souple
 * que les gestes du jour : un présent peut finir « Honoré » sans être passé par
 * l'appel, et un patient venu pendant une coupure aussi.
 */
create or replace function salle_finir(
  p_action uuid, p_rdv uuid, p_statut text, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_hl boolean := coalesce(p_hors_ligne, false);
  v_clic timestamptz := salle_heure_clic(p_clic, v_hl);
  v_jour date := (v_clic at time zone 'UTC')::date;
  v_medecin uuid; v_salle uuid; v_retard integer; r rendez_vous; v_st text; v_rang integer; v_issue text := 'applique';
  v_dernier record; v_perime boolean := false; v_ancien jsonb; v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  if p_statut is null or p_statut not in ('honore', 'absent', 'parti') then
    raise exception 'Statut final inconnu.' using errcode = 'check_violation';
  end if;
  select medecin_id into v_medecin from rendez_vous where id = p_rdv;
  v_salle := salle_ouvrir(v_medecin, 'peut_confirmer_annuler');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;
  select retard_min into v_retard from salles_attente where id = v_salle;
  select * into r from rendez_vous where id = p_rdv for update;
  if r.medecin_id is distinct from v_medecin then
    raise exception 'Ce patient vient de changer de médecin.' using errcode = 'PT409';
  end if;
  v_st := r.statut::text;
  v_rang := salle_rang(v_st);
  v_ancien := jsonb_build_array(salle_instantane(r));
  if v_st = 'expiree' then
    raise exception 'Cette demande a expiré sans réponse : prenez un nouveau rendez-vous.' using errcode = 'check_violation';
  end if;

  select j.type, j.clic_a into v_dernier from salle_journal j
   where j.rdv_ids @> array[p_rdv] and j.issue = 'applique' and j.defait_le is null
   order by j.clic_a desc, j.recu_a desc limit 1;
  v_perime := v_hl and coalesce(v_dernier.clic_a > v_clic, false);

  if v_st = p_statut then
    v_issue := 'deja';
  elsif not v_hl and p_version is not null and p_version <> r.version then
    raise exception 'Ce patient vient d''être modifié sur un autre appareil. Vérifiez son statut.' using errcode = 'PT409';
  elsif v_perime and v_dernier.type in ('corriger', 'ne_repond_pas', 'annuler_arrivee', 'trancher', 'defaire') then
    v_issue := 'ignore';
  elsif v_rang >= 4 then
    if not v_hl then
      raise exception 'Ce rendez-vous a déjà un statut final : passez par « Corriger ».' using errcode = 'check_violation';
    end if;
    v_issue := 'conflit';
  elsif p_statut = 'absent' and v_rang > 0 or p_statut = 'parti' and (v_rang not in (1, 2) or r.arrive_a is null) then
    if not v_hl then
      raise exception '%', case when p_statut = 'absent' then 'Ce patient est arrivé : utilisez « Parti » s''il est reparti.'
        else '« Parti » concerne un patient présent, reparti sans consulter.' end using errcode = 'check_violation';
    end if;
    v_issue := 'ignore';
  elsif r.date > v_jour or r.date < v_jour - 7 then
    raise exception 'Ce rendez-vous ne peut pas être clôturé ce jour.' using errcode = 'check_violation';
  elsif v_rang = 0 and v_clic < (r.date + r.heure) at time zone 'UTC' + make_interval(mins => v_retard) then
    raise exception 'Attendez % minutes après l''heure du rendez-vous.', v_retard using errcode = 'check_violation';
  end if;

  if v_issue = 'applique' then
    perform set_config('docteur224.salle_attente', '1', true);
    update rendez_vous set statut = p_statut::statut_rdv, position_manuelle = null, renvoye_fin_a = null,
      -- L'heure de fin n'est connue que si la consultation se termine maintenant.
      termine_a = case when v_st = 'en_consultation' and r.date = v_jour then v_clic end
     where id = r.id;
    perform set_config('docteur224.salle_attente', '0', true);
    if p_statut = 'absent' then perform salle_programmer_envoi(p_action, r.id, 'absent'); end if;
  end if;

  select * into r from rendez_vous where id = p_rdv;
  v_resultat := jsonb_build_object('issue', v_issue, 'rdvs', jsonb_build_array(salle_instantane(r)));
  if v_issue = 'conflit' then
    v_resultat := v_resultat || jsonb_build_object('propose', p_statut, 'actuel', v_st);
  end if;
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, hors_ligne, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, r.medecin_id, array[r.id], auth.uid(),
          case p_statut when 'honore' then 'terminer' when 'parti' then 'parti' else 'non_honore' end,
          v_issue, v_hl, v_clic, v_ancien, v_resultat -> 'rdvs', v_resultat);
  return v_resultat;
end;
$$;

/*
 * L'accueil signale une coupure, ou se ravise. Reçu après minuit, au retour du
 * réseau : les « Non honoré » de la nuit sont repris, s'ils n'ont pas bougé.
 */
create or replace function salle_signaler_coupure(
  p_action uuid, p_salle uuid, p_coupure boolean, p_clic timestamptz default null, p_hors_ligne boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_clic timestamptz := salle_heure_clic(p_clic, coalesce(p_hors_ligne, false));
  v_jour date := (v_clic at time zone 'UTC')::date;
  v_medecin uuid; j salle_journal; r rendez_vous; v_rdvs jsonb := '[]'; v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  select t.x into v_medecin from (
    select auth.uid() x union select a.medecin_id from assistants a where a.id = auth.uid()
    union select l.medecin_id from assistant_medecins l where l.assistant_id = auth.uid() and l.statut = 'accepte') t
   where salle_active_du_medecin(t.x) = p_salle and droit_sur_medecin(t.x, 'peut_confirmer_annuler') order by 1 limit 1;
  if v_medecin is null then
    raise exception 'Cette salle d''attente ne vous est pas ouverte.' using errcode = '42501';
  end if;
  perform salle_verrou(p_salle);
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;

  if coalesce(p_coupure, false) then
    insert into salle_coupures (salle_id, date, signalee_par, signalee_le) values (p_salle, v_jour, auth.uid(), v_clic) on conflict do nothing;
    perform set_config('docteur224.salle_attente', '1', true);
    for j in select * from salle_journal x where x.salle_id = p_salle and x.type = 'non_honore_minuit' and x.defait_le is null
               and x.ancien -> 0 ->> 'date' = v_jour::text loop
      update rendez_vous x set statut = 'confirme'
       where x.id = j.rdv_ids[1] and x.statut = 'absent' and x.version = (j.nouveau -> 0 ->> 'version')::integer returning * into r;
      if found then
        update salle_envois set etat = 'annule', traite_le = now() where action_id = j.action_id and etat = 'programme';
        update salle_journal set defait_le = now() where action_id = j.action_id;
        v_rdvs := v_rdvs || salle_instantane(r);
      end if;
    end loop;
    perform set_config('docteur224.salle_attente', '0', true);
    update salle_nuits set issue = 'signalee' where salle_id = p_salle and date = v_jour;
  elsif v_jour = current_date then
    delete from salle_coupures where salle_id = p_salle and date = v_jour;
  end if;

  v_resultat := jsonb_build_object('issue', 'applique', 'rdvs', v_rdvs);
  insert into salle_journal (action_id, salle_id, medecin_id, auteur_id, type, issue, hors_ligne, clic_a, resultat)
  values (p_action, p_salle, v_medecin, auth.uid(), case when p_coupure then 'coupure' else 'coupure_retiree' end,
          'applique', coalesce(p_hors_ligne, false), v_clic, v_resultat);
  return v_resultat;
end;
$$;

/* ======================= 4. Ce que l'écran doit savoir ======================= */

create or replace function salle_fin_de_journee(p_medecins uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'signalees', (select coalesce(jsonb_agg(k.salle_id), '[]') from salle_coupures k
                   where k.date = current_date and k.salle_id in (select salle_active_du_medecin(m) from unnest(p_medecins) m)),
    -- Par médecin : l'heure de fermeture, et la plus longue coupure du jour si elle suspend la règle de minuit.
    'medecins', (
      select coalesce(jsonb_object_agg(m, jsonb_build_object(
        'fermeture', (select to_char(max(ht.heure_fin), 'HH24:MI') from horaires_types ht
                       where ht.medecin_id = m and ht.jour_semaine = extract(dow from current_date)::int),
        'coupure', (select case when n >= 30 then n end from salle_coupure_min(m, current_date) n))), '{}')
      from unnest(p_medecins) m),
    -- Les jours passés, sans statut final ou avec deux statuts à départager.
    'veille', (
      select coalesce(jsonb_agg(salle_instantane(rv) - 'etablissement_id' || jsonb_build_object(
        'prenom', coalesce(u.prenom, p.prenom, sc.prenom, ''), 'nom', coalesce(u.nom, p.nom, sc.nom, 'Patient'), 'motif', null,
        'coupure', exists (select 1 from salle_nuits n where n.medecin_id = rv.medecin_id and n.date = rv.date and n.issue <> 'applique'),
        'conflit', k.conflit) order by rv.date desc, rv.heure, rv.id), '[]')
      from unnest(p_medecins) m
      join salles_attente s on s.id = salle_active_du_medecin(m)
      join rendez_vous rv on rv.medecin_id = m and rv.date < current_date
       and rv.date >= greatest(current_date - 7, (s.ouverte_le at time zone 'UTC')::date) and rv.lieu = 'cabinet'
      left join utilisateurs u on u.id = rv.patient_id
      left join proches p on p.id = rv.proche_id
      left join patients_sans_compte sc on sc.id = rv.patient_sans_compte_id
      left join lateral (select jsonb_build_object('actuel', j.resultat ->> 'actuel', 'propose', j.resultat ->> 'propose') conflit
                           from salle_journal j where j.rdv_ids @> array[rv.id] and j.issue = 'conflit' and j.resolu_le is null
                          order by j.recu_a desc limit 1) k on true
      where droit_sur_medecin(m, 'peut_confirmer_annuler')
        and (rv.statut in ('confirme', 'present', 'appele', 'en_consultation') or k.conflit is not null)));
$$;

create or replace function salle_journee(p_date date default current_date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_medecins uuid[];
begin
  if auth.uid() is null or not compte_actif() then
    raise exception 'Connectez-vous.' using errcode = '42501';
  end if;
  if p_date is null or p_date < current_date - 7 or p_date > current_date + 1 then
    raise exception 'Cette journée n''est pas disponible.' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(m), '{}') into v_medecins from (
    select auth.uid() m union select a.medecin_id from assistants a where a.id = auth.uid()
    union select l.medecin_id from assistant_medecins l where l.assistant_id = auth.uid() and l.statut = 'accepte'
  ) t where droit_sur_medecin(m, 'peut_voir_agenda') and salle_active_du_medecin(m) is not null;

  return jsonb_build_object(
    'maintenant', now(),
    'date', p_date,
    'salles', (select coalesce(jsonb_agg(to_jsonb(s) - 'cree_le' - 'proprietaire_id' - 'etablissement_id'), '[]')
                 from salles_attente s where s.id in (select salle_active_du_medecin(m) from unnest(v_medecins) m)),
    'medecins', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m, 'nom', nom_medecin(m), 'salle_id', salle_active_du_medecin(m),
        'cabinet', sm.cabinet, 'utilise_tv', coalesce(sm.utilise_tv, true), 'ordre', coalesce(sm.ordre, 'rdv'),
        'absent', p_date = current_date and absence_couvre(m, p_date, localtime),
        'absence_salle', exists (select 1 from absences a where a.medecin_id = m and a.declaree_salle and a.date_debut = p_date),
        'retour', (select to_char(a.heure_fin, 'HH24:MI') from absences a
                    where a.medecin_id = m and a.declaree_salle and a.date_debut = p_date limit 1),
        'droits', jsonb_build_object(
          'statuts', droit_sur_medecin(m, 'peut_confirmer_annuler'), 'deplacer', droit_sur_medecin(m, 'peut_reprogrammer'),
          'ajouter', droit_sur_medecin(m, 'peut_creer_rdv'), 'transferer', droit_sur_medecin(m, 'peut_transferer'),
          'tv', droit_sur_medecin(m, 'peut_gerer_tv'))
      ) order by nom_medecin(m)), '[]')
      from unnest(v_medecins) m
      left join salle_medecins sm on sm.medecin_id = m and sm.salle_id = salle_active_du_medecin(m)),
    'rdvs', (
      select coalesce(jsonb_agg(salle_instantane(rv) - 'etablissement_id' || jsonb_build_object(
        'prenom', coalesce(u.prenom, p.prenom, sc.prenom, ''), 'nom', coalesce(u.nom, p.nom, sc.nom, 'Patient'),
        'motif', rv.motif,
        -- Comment le prévenir, sans donner son numéro.
        'contact', case when rv.patient_sans_compte_id is null then 'compte' when nullif(btrim(sc.telephone), '') is null then 'aucun'
          when sc.accord_sms then 'sms' else 'accord' end,
        'message', (select jsonb_build_object('type', e.type, 'etat', e.etat, 'a', coalesce(e.traite_le, e.programme_pour), 'sms', e.sms_etat)
                      from salle_envois e where e.rendez_vous_id = rv.id and e.etat <> 'annule' order by e.programme_pour desc limit 1),
        'conflit', (select jsonb_build_object('actuel', j.resultat ->> 'actuel', 'propose', j.resultat ->> 'propose')
                      from salle_journal j where j.rdv_ids @> array[rv.id] and j.issue = 'conflit' and j.resolu_le is null
                      order by j.recu_a desc limit 1)
      ) order by rv.heure, rv.id), '[]')
      from rendez_vous rv
      left join utilisateurs u on u.id = rv.patient_id
      left join proches p on p.id = rv.proche_id
      left join patients_sans_compte sc on sc.id = rv.patient_sans_compte_id
      where rv.medecin_id = any (v_medecins) and rv.date = p_date and rv.statut <> 'expiree' and rv.lieu = 'cabinet'),
    -- Partis vers un autre jour : ils ne sont plus dans la liste, mais l'accueil doit pouvoir répondre.
    'reportes', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.heure, t.id), '[]') from (
        select distinct on (rv.id) rv.id, rv.medecin_id, a ->> 'heure' as heure, rv.date as vers_date, to_char(rv.heure, 'HH24:MI') as vers_heure,
               coalesce(u.prenom, p.prenom, sc.prenom, '') as prenom, coalesce(u.nom, p.nom, sc.nom, 'Patient') as nom
          from salle_journal j
          cross join lateral jsonb_array_elements(j.ancien) a
          join rendez_vous rv on rv.id = (a ->> 'id')::uuid
          left join utilisateurs u on u.id = rv.patient_id
          left join proches p on p.id = rv.proche_id
          left join patients_sans_compte sc on sc.id = rv.patient_sans_compte_id
         where j.medecin_id = any (v_medecins) and j.clic_a >= p_date::timestamp at time zone 'UTC'
           and j.clic_a < (p_date + 1)::timestamp at time zone 'UTC'
           and j.type in ('reporter', 'medecin_absent') and j.issue = 'applique' and j.defait_le is null
           and a ->> 'date' = p_date::text and rv.date <> p_date and rv.statut <> 'annule' and rv.medecin_id = any (v_medecins)
         order by rv.id, j.clic_a desc) t))
    -- 0119 : la clôture du jour, et ce qui reste des jours passés.
    || case when p_date = current_date then jsonb_build_object('fin', salle_fin_de_journee(v_medecins)) else '{}'::jsonb end;
end;
$$;

/* ======================= 5. La nuit ======================= */

/** À appeler aussi souvent que voulu : chaque journée n'est traitée qu'une fois par médecin. */
create or replace function salle_passer_minuit() returns integer
language plpgsql security definer set search_path = public as $$
declare t record; r rendez_vous; n rendez_vous; v_issue text; v_passes integer; v_total integer := 0; v_action uuid;
begin
  for t in
    select m.id medecin, s.id salle, s.retard_min, g::date jour
      from salles_attente s
      join medecins m on salle_du_medecin(m.id) = s.id
      cross join lateral generate_series(greatest((s.ouverte_le at time zone 'UTC')::date, current_date - 7)::timestamp,
                                         (current_date - 1)::timestamp, interval '1 day') g
     where s.active and not exists (select 1 from salle_nuits x where x.medecin_id = m.id and x.date = g::date)
     order by s.id, m.id, g
  loop
    perform salle_verrou(t.salle);
    v_issue := coalesce(salle_coupure_du_jour(t.medecin, t.jour), 'applique');
    insert into salle_nuits (medecin_id, date, salle_id, issue, traitee_le) values (t.medecin, t.jour, t.salle, v_issue, now())
      on conflict do nothing;
    if not found or v_issue <> 'applique' then continue; end if;

    v_passes := 0;
    perform set_config('docteur224.salle_attente', '1', true);
    for r in select * from rendez_vous rv
              where rv.medecin_id = t.medecin and rv.date = t.jour and rv.statut = 'confirme' and rv.lieu = 'cabinet'
                and rv.date + rv.heure + make_interval(mins => t.retard_min) <= localtimestamp
                -- Le médecin n'était pas là : ce n'est pas le patient qui a manqué.
                and not absence_couvre(t.medecin, t.jour, rv.heure)
                and not exists (select 1 from salle_journal j where j.rdv_ids @> array[rv.id] and j.issue = 'conflit' and j.resolu_le is null)
              for update loop
      v_action := gen_random_uuid();
      update rendez_vous set statut = 'absent' where id = r.id returning * into n;
      insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, type, issue, clic_a, ancien, nouveau, resultat)
      values (v_action, t.salle, t.medecin, array[r.id], 'non_honore_minuit', 'applique', now(),
              jsonb_build_array(salle_instantane(r)), jsonb_build_array(salle_instantane(n)), '{}');
      -- Prévenu à 8 h : personne n'est réveillé, et l'accueil a le temps de corriger.
      insert into salle_envois (action_id, rendez_vous_id, type, programme_pour)
      values (v_action, r.id, 'absent', greatest(now(), (current_date + time '08:00') at time zone 'UTC'));
      v_passes := v_passes + 1;
    end loop;
    perform set_config('docteur224.salle_attente', '0', true);
    update salle_nuits set passes = v_passes where medecin_id = t.medecin and date = t.jour;
    v_total := v_total + v_passes;
  end loop;
  delete from salle_presences where fin < now() - interval '30 days';
  return v_total;
end;
$$;

/** Une arrivée retrouvée après coup contredit l'absence : le patient n'est pas prévenu tant que l'accueil n'a pas tranché. */
create or replace function retenir_message_en_conflit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update salle_envois set etat = 'annule', traite_le = now()
   where rendez_vous_id = any (new.rdv_ids) and type = 'absent' and etat = 'programme';
  return null;
end;
$$;
drop trigger if exists salle_conflit_message on salle_journal;
create trigger salle_conflit_message after insert on salle_journal
  for each row when (new.issue = 'conflit') execute function retenir_message_en_conflit();

/* ======================= 6. Conservation (éteinte) ======================= */

/*
 * Rend anonyme ce qui a dépassé la durée réglée dans `salle_conservation`. Sans
 * durée, ne fait rien. Pour l'allumer, après avis du juriste :
 *   update salle_conservation set journal_mois = 12, sms_mois = 3;
 * Heures et statuts restent, sans patient, sans auteur, sans identifiant de geste.
 */
create or replace function salle_anonymiser(p_limite integer default 500) returns integer
language plpgsql security definer set search_path = public as $$
declare k salle_conservation; v_nb integer := 0; v_sms integer := 0;
begin
  select * into k from salle_conservation where id = 1;
  if k.journal_mois is not null then
    update salle_journal j set action_id = gen_random_uuid(), rdv_ids = '{}', auteur_id = null, resultat = '{}',
      ancien = salle_sans_identite(j.ancien), nouveau = salle_sans_identite(j.nouveau)
     where j.action_id in (
       select x.action_id from salle_journal x
        where x.clic_a < now() - make_interval(months => k.journal_mois)
          and (x.auteur_id is not null or x.rdv_ids <> '{}' or x.resultat <> '{}') limit p_limite for update skip locked);
    get diagnostics v_nb = row_count;
  end if;
  if k.sms_mois is not null then
    update messages_envoyes m set destinataire = ''
     where m.id in (select x.id from messages_envoyes x where x.motif = 'salle_attente'
                      and x.envoye_le < now() - make_interval(months => k.sms_mois) and x.destinataire <> '' limit p_limite for update skip locked);
    get diagnostics v_sms = row_count;
  end if;
  return v_nb + v_sms;
end;
$$;

create or replace function salle_sans_identite(p_etats jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg((select jsonb_object_agg(k, v) from jsonb_each(e) x(k, v)
    where k in ('date', 'heure', 'statut', 'arrive_a', 'appele_a', 'entre_a', 'termine_a', 'nb_appels', 'sans_rendez_vous'))), '[]')
  from jsonb_array_elements(p_etats) e;
$$;

/* ======================= Droits d'exécution ======================= */

do $$
declare f text;
begin
  foreach f in array array[
    'noter_ouverture_salle()', 'retenir_message_en_conflit()', 'salle_coupure_min(uuid,date,timestamptz)', 'salle_coupure_du_jour(uuid,date)',
    'salle_fin_de_journee(uuid[])', 'salle_passer_minuit()', 'salle_anonymiser(integer)', 'salle_sans_identite(jsonb)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array[
    'salle_presence()', 'salle_finir(uuid,uuid,text,timestamptz,integer,boolean)',
    'salle_signaler_coupure(uuid,uuid,boolean,timestamptz,boolean)', 'salle_journee(date)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
