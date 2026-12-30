-- 0114 : salle d'attente, une fonction par geste
--
-- Les règles vivent ici, pas dans l'écran : l'ordinateur, le téléphone et un
-- envoi après une coupure suivent exactement les mêmes. Chaque geste réussit en
-- entier ou pas du tout.
--
-- Chaque appel porte :
--   p_action     identifiant créé sur l'appareil. Renvoyé deux fois, il ne
--                compte qu'une fois et rend la même réponse ;
--   p_clic       l'heure réelle du clic, pas celle de l'envoi ;
--   p_version    la version affichée à l'écran, pour refuser un geste fait sur
--                une ligne modifiée entre-temps (code PT409, « conflit ») ;
--   p_hors_ligne vrai pour un geste fait pendant une coupure : il n'échoue
--                alors pas pour une question d'ordre, l'état le plus avancé
--                l'emporte.
--
-- Chaque réponse porte `issue` :
--   applique · deja (déjà fait) · ignore (dépassé par un état plus avancé) ·
--   conflit (deux statuts finaux différents : l'assistante tranche).

/* ============================ Outils internes ============================ */

/** L'état d'une ligne, sans nom ni motif de consultation. Sert au journal et à « Annuler ». */
create or replace function salle_instantane(r rendez_vous) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'id', r.id, 'medecin_id', r.medecin_id, 'etablissement_id', r.etablissement_id,
    'date', r.date, 'heure', to_char(r.heure, 'HH24:MI'), 'statut', r.statut,
    'salle_id', r.salle_id, 'ticket', r.ticket, 'arrive_a', r.arrive_a, 'appele_a', r.appele_a,
    'entre_a', r.entre_a, 'termine_a', r.termine_a, 'nb_appels', r.nb_appels,
    'renvoye_fin_a', r.renvoye_fin_a, 'position_manuelle', r.position_manuelle,
    'heure_initiale', to_char(r.heure_initiale, 'HH24:MI'), 'medecin_origine_id', r.medecin_origine_id,
    'occupe_creneau', r.occupe_creneau, 'sans_rendez_vous', r.sans_rendez_vous, 'version', r.version);
$$;

/** Attendu < présent < appelé < en consultation < honoré. Les autres finaux sont à part (9). */
create or replace function salle_rang(p_statut text) returns integer
language sql immutable as $$
  select case p_statut when 'en_attente' then 0 when 'confirme' then 0 when 'present' then 1
    when 'appele' then 2 when 'en_consultation' then 3 when 'honore' then 4 else 9 end;
$$;

/** La réponse déjà donnée à ce geste, s'il a déjà été reçu de cette personne. */
create or replace function salle_deja_recu(p_action uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare j salle_journal;
begin
  if auth.uid() is null then
    raise exception 'Connectez-vous.' using errcode = '42501';
  end if;
  if p_action is null then
    raise exception 'Geste sans identifiant.' using errcode = 'check_violation';
  end if;
  select * into j from salle_journal where action_id = p_action;
  if not found then
    return null;
  end if;
  if j.auteur_id is distinct from auth.uid() then
    raise exception 'Identifiant de geste déjà utilisé.' using errcode = '42501';
  end if;
  return j.resultat || jsonb_build_object('deja_recu', true);
end;
$$;

/** Contrôle le droit, exige une salle active, et prend le tour de rôle. */
create or replace function salle_ouvrir(p_medecin uuid, p_permission text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_salle uuid;
begin
  if not droit_sur_medecin(p_medecin, p_permission) then
    raise exception 'Vous n''avez pas ce droit pour ce médecin.' using errcode = '42501';
  end if;
  v_salle := salle_active_du_medecin(p_medecin);
  if v_salle is null then
    raise exception 'La salle d''attente n''est pas active pour ce médecin.' using errcode = 'check_violation';
  end if;
  perform salle_verrou(v_salle);
  return v_salle;
end;
$$;

/** L'heure du clic, jamais dans le futur. En ligne, elle ne peut pas non plus être ancienne. */
create or replace function salle_heure_clic(p_clic timestamptz, p_hors_ligne boolean) returns timestamptz
language sql stable as $$
  select case when p_hors_ligne then least(coalesce(p_clic, now()), now())
    else greatest(least(coalesce(p_clic, now()), now()), now() - interval '5 minutes') end;
$$;

create or replace function salle_programmer_envoi(p_action uuid, p_rdv uuid, p_type text) returns void
language sql security definer set search_path = public as $$
  -- Un second geste sur le même patient remplace le message en attente.
  update salle_envois set etat = 'annule', traite_le = now() where rendez_vous_id = p_rdv and etat = 'programme';
  insert into salle_envois (action_id, rendez_vous_id, type, programme_pour)
  values (p_action, p_rdv, p_type, now() + interval '15 seconds');
$$;

/* ====================== Les gestes sur un seul patient ====================== */

create or replace function salle_agir(
  p_action uuid, p_type text, p_rdv uuid, p_clic timestamptz, p_version integer,
  p_hors_ligne boolean, p_params jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb;
  v_hl boolean := coalesce(p_hors_ligne, false);
  v_clic timestamptz := salle_heure_clic(p_clic, v_hl);
  v_medecin uuid;
  v_salle uuid;
  s salles_attente;
  r rendez_vous;
  autre rendez_vous;
  v_st text;
  v_rang integer;
  v_cible text;
  v_cible_rang integer;
  v_issue text := 'applique';
  v_dernier record;
  v_perime boolean := false;
  v_recul boolean := false;
  v_ancien jsonb;
  v_nouveau jsonb;
  v_extra jsonb := '{}';
  v_resultat jsonb;
  v_arrivee timestamptz;
  v_ticket text;
  v_avant_arrivee text;
begin
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;

  select medecin_id into v_medecin from rendez_vous where id = p_rdv;
  v_salle := salle_ouvrir(v_medecin, 'peut_confirmer_annuler');

  -- Relu une fois le tour obtenu : un double envoi simultané attend ici.
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;

  select * into s from salles_attente where id = v_salle;
  select * into r from rendez_vous where id = p_rdv for update;
  if r.medecin_id is distinct from v_medecin then
    raise exception 'Ce patient vient de changer de médecin.' using errcode = 'PT409';
  end if;

  v_st := r.statut::text;
  v_rang := salle_rang(v_st);
  v_ancien := jsonb_build_array(salle_instantane(r));
  v_cible := case p_type
    when 'arriver' then 'present' when 'appeler' then 'appele' when 'entrer' then 'en_consultation'
    when 'terminer' then 'honore' when 'parti' then 'parti' when 'non_honore' then 'absent'
    when 'annuler' then 'annule' end;
  v_cible_rang := salle_rang(v_cible);

  if v_st = 'expiree' then
    raise exception 'Cette demande a expiré sans réponse : prenez un nouveau rendez-vous.' using errcode = 'check_violation';
  end if;

  -- Le dernier geste connu sur ce patient. S'il est plus récent que ce clic, le
  -- clic est périmé ; s'il s'agissait d'un retour en arrière voulu, il l'emporte.
  select j.type, j.clic_a into v_dernier from salle_journal j
   where j.rdv_ids @> array[p_rdv] and j.issue = 'applique' and j.defait_le is null
   order by j.clic_a desc, j.recu_a desc limit 1;
  if v_hl and v_dernier.clic_a > v_clic then
    v_perime := true;
    v_recul := v_dernier.type in ('corriger', 'ne_repond_pas', 'annuler_arrivee', 'trancher', 'defaire');
  end if;

  /* ----- Faut-il appliquer ? ----- */
  if v_cible is not null and v_st = v_cible and p_type <> 'appeler' then
    v_issue := 'deja';
  elsif not v_hl and p_version is not null and p_version <> r.version then
    raise exception 'Ce patient vient d''être modifié sur un autre appareil. Vérifiez son statut.' using errcode = 'PT409';
  elsif v_hl then
    if v_recul then
      v_issue := 'ignore';
    elsif p_type in ('arriver', 'appeler', 'entrer', 'terminer') then
      if v_st in ('absent', 'annule') or (v_st = 'parti' and (p_type = 'terminer' or not v_perime)) then
        v_issue := 'conflit';
      elsif v_st = 'parti' or v_rang > v_cible_rang then
        v_issue := 'ignore';
      end if;
    elsif p_type in ('parti', 'non_honore', 'annuler') then
      if v_rang >= 4 then
        v_issue := 'conflit';
      elsif (p_type = 'parti' and (v_rang not in (1, 2) or r.arrive_a is null))
         or (p_type <> 'parti' and v_rang > 0) then
        v_issue := 'ignore';
      end if;
    elsif p_type = 'ne_repond_pas' and v_st <> 'appele'
       or p_type = 'annuler_arrivee' and v_st <> 'present'
       or p_type = 'placer' and (v_st <> 'present' or v_perime)
       or p_type = 'modifier_arrivee' and r.arrive_a is null
       or p_type = 'corriger' and (v_perime or v_st in ('en_attente', 'confirme', 'present', 'annule')) then
      v_issue := 'ignore';
    end if;
  else
    -- En ligne : la transition doit exister, et le refus dit pourquoi.
    if p_type = 'arriver' and v_rang > 0 and v_rang < 9 then
      raise exception 'Ce patient est déjà arrivé.' using errcode = 'check_violation';
    elsif p_type in ('arriver', 'annuler', 'non_honore') and v_rang > 0 then
      raise exception '%', case when p_type = 'annuler' or p_type = 'non_honore' and v_rang < 9
        then 'Ce patient est arrivé : utilisez « Parti » s''il est reparti.'
        else 'Ce rendez-vous a déjà un statut final : passez par « Corriger ».' end using errcode = 'check_violation';
    elsif p_type = 'appeler' and v_st not in ('present', 'appele') then
      raise exception 'Seul un patient présent peut être appelé.' using errcode = 'check_violation';
    elsif p_type = 'ne_repond_pas' and v_st <> 'appele' then
      raise exception 'Ce patient n''est pas appelé.' using errcode = 'check_violation';
    elsif p_type = 'entrer' and v_st <> 'appele' then
      raise exception 'Appelez le patient avant de le faire entrer.' using errcode = 'check_violation';
    elsif p_type = 'terminer' and v_st <> 'en_consultation' then
      raise exception 'Ce patient n''est pas en consultation.' using errcode = 'check_violation';
    elsif p_type = 'parti' and (v_st not in ('present', 'appele') or r.arrive_a is null) then
      raise exception '« Parti » concerne un patient présent, reparti sans consulter.' using errcode = 'check_violation';
    elsif p_type = 'parti' and v_st = 'appele' and r.nb_appels < 3 then
      raise exception 'Appelez ce patient trois fois avant de le marquer parti, ou annulez l''appel.' using errcode = 'check_violation';
    elsif p_type in ('annuler_arrivee', 'placer') and v_st <> 'present' then
      raise exception 'Ce patient n''est pas dans la file.' using errcode = 'check_violation';
    elsif p_type = 'modifier_arrivee' and r.arrive_a is null then
      raise exception 'Ce patient n''est pas encore arrivé.' using errcode = 'check_violation';
    elsif p_type = 'corriger' and v_st = 'annule' then
      raise exception 'Un rendez-vous annulé ne se reprend pas : prenez un nouveau rendez-vous.' using errcode = 'check_violation';
    elsif p_type = 'corriger' and v_st in ('en_attente', 'confirme', 'present') then
      raise exception 'Il n''y a rien à corriger.' using errcode = 'check_violation';
    end if;
  end if;

  if v_issue = 'applique' and p_type in ('arriver', 'appeler', 'entrer', 'terminer')
     and r.date <> (v_clic at time zone 'UTC')::date then
    raise exception 'Ce rendez-vous n''est pas pour ce jour.' using errcode = 'check_violation';
  end if;

  /* ----- Les heures, vérifiées avant d'écrire ----- */
  if p_type in ('arriver', 'modifier_arrivee') then
    v_arrivee := coalesce((p_params ->> 'arrivee')::timestamptz, case when p_type = 'arriver' then v_clic end);
    if v_arrivee is null then
      raise exception 'Indiquez l''heure d''arrivée.' using errcode = 'check_violation';
    elsif v_arrivee > now() then
      raise exception 'L''heure d''arrivée est dans le futur.' using errcode = 'check_violation';
    elsif (v_arrivee at time zone 'UTC')::date <> r.date then
      raise exception 'L''heure d''arrivée n''est pas du jour du rendez-vous.' using errcode = 'check_violation';
    elsif p_type = 'modifier_arrivee' and v_arrivee > coalesce(r.entre_a, r.appele_a, 'infinity') then
      raise exception 'Le patient a été appelé avant cette heure.' using errcode = 'check_violation';
    end if;
  end if;
  if v_issue = 'applique' and p_type = 'non_honore'
     and v_clic < (r.date + r.heure) at time zone 'UTC' + make_interval(mins => s.retard_min) then
    raise exception 'Attendez % minutes après l''heure du rendez-vous.', s.retard_min using errcode = 'check_violation';
  end if;
  if v_issue = 'applique' and p_type = 'annuler' and coalesce(btrim(p_params ->> 'motif'), '') = '' then
    raise exception 'Indiquez le motif de l''annulation.' using errcode = 'check_violation';
  end if;

  perform set_config('docteur224.salle_attente', '1', true);

  -- Arrivé plus tôt qu'enregistré : l'attente se compte depuis la première heure.
  if p_type = 'arriver' and v_issue in ('deja', 'ignore') and v_hl and not v_recul and v_arrivee < r.arrive_a then
    update rendez_vous set arrive_a = v_arrivee where id = r.id;
  end if;

  if v_issue = 'applique' then
    -- L'autre patient concerné chez ce médecin : appel remplacé, consultation finie.
    if p_type in ('appeler', 'entrer') and v_st is distinct from v_cible then
      select * into autre from rendez_vous
       where medecin_id = r.medecin_id and date = r.date and statut::text = v_cible and id <> r.id for update;
    end if;

    case p_type
    when 'arriver' then
      v_ticket := case when v_hl and p_params ->> 'ticket' ~ '^[A-Z][0-9]{2,3}$'
        and not exists (select 1 from rendez_vous x where x.salle_id = v_salle and x.date = r.date
                          and x.ticket = p_params ->> 'ticket' and x.id <> r.id)
        then p_params ->> 'ticket' end;
      update rendez_vous set statut = 'present', arrive_a = v_arrivee, salle_id = v_salle,
        ticket = coalesce(ticket, v_ticket, salle_prochain_ticket(v_salle, r.date)) where id = r.id;

    when 'annuler_arrivee' then
      if r.sans_rendez_vous then
        update rendez_vous set statut = 'annule', motif_annulation = 'Arrivée enregistrée par erreur' where id = r.id;
      else
        select j.ancien -> 0 ->> 'statut' into v_avant_arrivee from salle_journal j
         where j.rdv_ids @> array[r.id] and j.type = 'arriver' and j.issue = 'applique' order by j.recu_a desc limit 1;
        update rendez_vous set arrive_a = null, position_manuelle = null, renvoye_fin_a = null, nb_appels = 0,
          statut = case when v_avant_arrivee = 'en_attente' then 'en_attente' else 'confirme' end::statut_rdv
         where id = r.id;
      end if;

    when 'modifier_arrivee' then
      update rendez_vous set arrive_a = v_arrivee where id = r.id;

    when 'appeler' then
      if v_st = 'appele' then
        update rendez_vous set nb_appels = nb_appels + 1, appele_a = greatest(appele_a, v_clic) where id = r.id;
      elsif autre.id is not null and autre.appele_a > v_clic then
        -- Appel ancien, reçu après un appel plus récent : on le compte, sans reprendre la place.
        update rendez_vous set statut = 'present', arrive_a = coalesce(arrive_a, v_clic), nb_appels = nb_appels + 1 where id = r.id;
      else
        if autre.id is not null then
          v_ancien := v_ancien || salle_instantane(autre);
          update rendez_vous set statut = 'present' where id = autre.id;
          v_extra := jsonb_build_object('remplace', autre.id);
        end if;
        update rendez_vous set statut = 'appele', appele_a = v_clic, nb_appels = nb_appels + 1,
          arrive_a = coalesce(arrive_a, v_clic) where id = r.id;
      end if;

    when 'ne_repond_pas' then
      update rendez_vous set statut = 'present', renvoye_fin_a = v_clic, position_manuelle = null where id = r.id;
      v_extra := jsonb_build_object('proposer_parti', r.nb_appels >= 3);

    when 'entrer' then
      if autre.id is not null and autre.entre_a > v_clic then
        -- Un autre est entré depuis : celui-ci a donc terminé.
        update rendez_vous set statut = 'honore', arrive_a = coalesce(arrive_a, v_clic), entre_a = v_clic,
          termine_a = autre.entre_a, position_manuelle = null where id = r.id;
      else
        if autre.id is not null then
          v_ancien := v_ancien || salle_instantane(autre);
          update rendez_vous set statut = 'honore', termine_a = v_clic where id = autre.id;
          v_extra := jsonb_build_object('termine', autre.id);
        end if;
        update rendez_vous set statut = 'en_consultation', entre_a = v_clic, termine_a = null,
          arrive_a = coalesce(arrive_a, v_clic), position_manuelle = null, renvoye_fin_a = null where id = r.id;
      end if;

    when 'terminer' then
      update rendez_vous set statut = 'honore', termine_a = v_clic, arrive_a = coalesce(arrive_a, v_clic),
        position_manuelle = null, renvoye_fin_a = null where id = r.id;

    when 'parti' then
      update rendez_vous set statut = 'parti', position_manuelle = null where id = r.id;

    when 'non_honore' then
      update rendez_vous set statut = 'absent' where id = r.id;
      perform salle_programmer_envoi(p_action, r.id, 'absent');

    when 'annuler' then
      update rendez_vous set statut = 'annule', motif_annulation = left(btrim(p_params ->> 'motif'), 300) where id = r.id;
      perform salle_programmer_envoi(p_action, r.id, 'annule');

    when 'corriger' then
      -- Un appel lancé par erreur n'est pas compté. Un message en attente n'a plus lieu d'être.
      update salle_envois set etat = 'annule', traite_le = now() where rendez_vous_id = r.id and etat = 'programme';
      update rendez_vous set
        statut = case when arrive_a is not null then 'present' else 'confirme' end::statut_rdv,
        nb_appels = case when v_st = 'appele' then greatest(nb_appels - 1, 0) else nb_appels end,
        appele_a = null, entre_a = null, termine_a = null
       where id = r.id;

    when 'placer' then
      update rendez_vous set position_manuelle = (p_params ->> 'position')::numeric where id = r.id;

    else
      raise exception 'Geste inconnu.' using errcode = 'check_violation';
    end case;
  end if;

  perform set_config('docteur224.salle_attente', '0', true);

  select jsonb_agg(salle_instantane(x) order by x.id <> r.id) into v_nouveau
    from rendez_vous x where x.id in (r.id, case when v_extra ?| array['remplace', 'termine'] then autre.id end);
  v_resultat := jsonb_build_object('issue', v_issue, 'rdvs', v_nouveau) || v_extra;
  if v_issue = 'conflit' then
    v_resultat := v_resultat || jsonb_build_object('propose', v_cible, 'actuel', v_st);
  end if;

  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, hors_ligne, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, r.medecin_id,
          array(select (e ->> 'id')::uuid from jsonb_array_elements(v_nouveau) e),
          auth.uid(), p_type, v_issue, v_hl, v_clic, v_ancien, v_nouveau, v_resultat);
  return v_resultat;
end;
$$;

create or replace function salle_arriver(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null,
  p_hors_ligne boolean default false, p_arrivee timestamptz default null, p_ticket text default null) returns jsonb
language sql security definer set search_path = public as $$
  select salle_agir(p_action, 'arriver', p_rdv, p_clic, p_version, p_hors_ligne,
    jsonb_strip_nulls(jsonb_build_object('arrivee', p_arrivee, 'ticket', p_ticket))); $$;

create or replace function salle_annuler_arrivee(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'annuler_arrivee', p_rdv, p_clic, p_version, p_hors_ligne); $$;

create or replace function salle_modifier_arrivee(p_action uuid, p_rdv uuid, p_arrivee timestamptz, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$
  select salle_agir(p_action, 'modifier_arrivee', p_rdv, p_clic, p_version, p_hors_ligne, jsonb_strip_nulls(jsonb_build_object('arrivee', p_arrivee))); $$;

/** « Appeler », et « Rappeler » sur un patient déjà appelé. */
create or replace function salle_appeler(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'appeler', p_rdv, p_clic, p_version, p_hors_ligne); $$;

create or replace function salle_ne_repond_pas(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'ne_repond_pas', p_rdv, p_clic, p_version, p_hors_ligne); $$;

create or replace function salle_faire_entrer(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'entrer', p_rdv, p_clic, p_version, p_hors_ligne); $$;

create or replace function salle_terminer(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'terminer', p_rdv, p_clic, p_version, p_hors_ligne); $$;

create or replace function salle_marquer_parti(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'parti', p_rdv, p_clic, p_version, p_hors_ligne); $$;

create or replace function salle_marquer_non_honore(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'non_honore', p_rdv, p_clic, p_version, p_hors_ligne); $$;

create or replace function salle_annuler(p_action uuid, p_rdv uuid, p_motif text, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$
  select salle_agir(p_action, 'annuler', p_rdv, p_clic, p_version, p_hors_ligne, jsonb_build_object('motif', p_motif)); $$;

create or replace function salle_corriger(p_action uuid, p_rdv uuid, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$ select salle_agir(p_action, 'corriger', p_rdv, p_clic, p_version, p_hors_ligne); $$;

/** Place choisie en glissant. `null` rend ce patient à l'ordre automatique. */
create or replace function salle_placer(p_action uuid, p_rdv uuid, p_position numeric, p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false) returns jsonb
language sql security definer set search_path = public as $$
  select salle_agir(p_action, 'placer', p_rdv, p_clic, p_version, p_hors_ligne, jsonb_build_object('position', p_position)); $$;

/** « Rétablir » : toute la file de ce médecin reprend l'ordre automatique. */
create or replace function salle_retablir_ordre(p_action uuid, p_medecin uuid, p_clic timestamptz default null, p_hors_ligne boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_salle uuid;
  v_clic timestamptz := salle_heure_clic(p_clic, p_hors_ligne);
  v_ancien jsonb;
  v_nouveau jsonb;
  v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  v_salle := salle_ouvrir(p_medecin, 'peut_confirmer_annuler');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;
  select coalesce(jsonb_agg(salle_instantane(x)), '[]') into v_ancien from rendez_vous x
   where x.medecin_id = p_medecin and x.date = (v_clic at time zone 'UTC')::date and x.position_manuelle is not null;
  perform set_config('docteur224.salle_attente', '1', true);
  with m as (
    update rendez_vous x set position_manuelle = null
     where x.id in (select (e ->> 'id')::uuid from jsonb_array_elements(v_ancien) e) returning x.*
  ) select coalesce(jsonb_agg(salle_instantane(m::rendez_vous)), '[]') into v_nouveau from m;
  perform set_config('docteur224.salle_attente', '0', true);
  v_resultat := jsonb_build_object('issue', 'applique', 'rdvs', v_nouveau);
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, hors_ligne, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, p_medecin, array(select (e ->> 'id')::uuid from jsonb_array_elements(v_nouveau) e),
          auth.uid(), 'retablir_ordre', 'applique', coalesce(p_hors_ligne, false), v_clic, v_ancien, v_nouveau, v_resultat);
  return v_resultat;
end;
$$;

/** Deux statuts finaux différents après une coupure : l'assistante choisit. */
create or replace function salle_trancher(p_action uuid, p_rdv uuid, p_statut text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_salle uuid;
  r rendez_vous;
  v_ancien jsonb;
  v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  select * into r from rendez_vous where id = p_rdv;
  v_salle := salle_ouvrir(r.medecin_id, 'peut_confirmer_annuler');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;
  select * into r from rendez_vous where id = p_rdv for update;
  if p_statut is null or p_statut <> r.statut::text and not exists (
    select 1 from salle_journal j where j.rdv_ids @> array[p_rdv] and j.issue = 'conflit' and j.resolu_le is null
      and j.resultat ->> 'propose' = p_statut
  ) then
    raise exception 'Il n''y a pas de conflit à trancher avec ce statut.' using errcode = 'check_violation';
  end if;
  v_ancien := jsonb_build_array(salle_instantane(r));
  perform set_config('docteur224.salle_attente', '1', true);
  begin
    -- Un appel ou une consultation retrouvés après coup ne se rouvrent pas : le
    -- patient est venu, il redevient « présent » et l'assistante poursuit.
    update rendez_vous set
      statut = case when p_statut in ('appele', 'en_consultation') then 'present' else p_statut end::statut_rdv,
      arrive_a = case when p_statut in ('absent', 'annule') then null
                      else coalesce(arrive_a, (select min(j.clic_a) from salle_journal j where j.rdv_ids @> array[p_rdv] and j.issue = 'conflit')) end,
      termine_a = case when p_statut = 'honore' then coalesce(termine_a, (select max(j.clic_a) from salle_journal j
                         where j.rdv_ids @> array[p_rdv] and j.issue = 'conflit')) end,
      salle_id = case when p_statut in ('absent', 'annule') then salle_id else v_salle end,
      ticket = case when p_statut in ('absent', 'annule') then ticket else coalesce(ticket, salle_prochain_ticket(v_salle, r.date)) end,
      motif_annulation = case when p_statut = 'annule' then coalesce(motif_annulation, 'Annulé pendant une coupure') else null end
     where id = p_rdv and statut::text <> p_statut;
  exception when unique_violation or exclusion_violation then
    raise exception 'Ce créneau a été repris par un autre patient : ajoutez cette personne sans rendez-vous.' using errcode = 'PT409';
  end;
  perform set_config('docteur224.salle_attente', '0', true);
  update salle_envois set etat = 'annule', traite_le = now() where rendez_vous_id = p_rdv and etat = 'programme';
  update salle_journal set resolu_le = now() where rdv_ids @> array[p_rdv] and issue = 'conflit' and resolu_le is null;
  select * into r from rendez_vous where id = p_rdv;
  v_resultat := jsonb_build_object('issue', 'applique', 'rdvs', jsonb_build_array(salle_instantane(r)));
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, r.medecin_id, array[p_rdv], auth.uid(), 'trancher', 'applique', now(), v_ancien, v_resultat -> 'rdvs', v_resultat);
  return v_resultat;
end;
$$;

/* ========================= Patient sans rendez-vous ========================= */

/*
 * `p_rdv` est choisi par l'appareil : hors connexion, il doit pouvoir appeler ce
 * patient avant que le serveur ne l'ait jamais vu. `p_cle` désigne un patient
 * connu (« c- », « p- », « s- » + identifiant) ; sinon une fiche est ouverte.
 */
create or replace function salle_sans_rendez_vous(
  p_action uuid, p_rdv uuid, p_medecin uuid, p_prenom text default null, p_nom text default null,
  p_telephone text default null, p_motif text default null, p_cle text default null,
  p_clic timestamptz default null, p_hors_ligne boolean default false, p_ticket text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_hl boolean := coalesce(p_hors_ligne, false);
  v_clic timestamptz := salle_heure_clic(p_clic, v_hl);
  v_date date := (v_clic at time zone 'UTC')::date;
  v_salle uuid;
  v_patient uuid; v_proche uuid; v_fiche uuid;
  v_ticket text;
  r rendez_vous;
  v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  v_salle := salle_ouvrir(p_medecin, 'peut_creer_rdv');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;

  if coalesce(p_cle, '') <> '' then
    case left(p_cle, 2)
      when 'c-' then v_patient := substr(p_cle, 3)::uuid;
      when 'p-' then v_proche := substr(p_cle, 3)::uuid;
      when 's-' then v_fiche := substr(p_cle, 3)::uuid;
      else raise exception 'Patient inconnu.' using errcode = 'check_violation';
    end case;
    if not medecin_suit_beneficiaire(p_medecin, v_patient, v_proche, v_fiche) then
      raise exception 'Ce patient n''est pas dans la patientèle de ce médecin.' using errcode = '42501';
    end if;
  else
    if coalesce(btrim(p_nom), '') = '' or coalesce(btrim(p_prenom), '') = '' then
      raise exception 'Renseignez le nom et le prénom du patient.' using errcode = 'check_violation';
    end if;
    insert into patients_sans_compte (medecin_id, nom, prenom, telephone)
    values (p_medecin, btrim(p_nom), btrim(p_prenom), nullif(btrim(coalesce(p_telephone, '')), '')) returning id into v_fiche;
  end if;

  v_ticket := case when v_hl and p_ticket ~ '^[A-Z][0-9]{2,3}$'
    and not exists (select 1 from rendez_vous x where x.salle_id = v_salle and x.date = v_date and x.ticket = p_ticket)
    then p_ticket else salle_prochain_ticket(v_salle, v_date) end;

  perform set_config('docteur224.salle_attente', '1', true);
  insert into rendez_vous (
    id, medecin_id, date, heure, reserve_par, reserve_par_role, patient_id, proche_id, patient_sans_compte_id,
    motif, statut, source, salle_id, ticket, arrive_a, occupe_creneau, sans_rendez_vous)
  values (
    coalesce(p_rdv, gen_random_uuid()), p_medecin, v_date, date_trunc('minute', v_clic at time zone 'UTC')::time,
    auth.uid(), (select role from utilisateurs where id = auth.uid()), v_patient, v_proche, v_fiche,
    nullif(left(btrim(coalesce(p_motif, '')), 300), ''), 'present', 'cabinet', v_salle, v_ticket, v_clic, false, true)
  returning * into r;
  perform set_config('docteur224.salle_attente', '0', true);

  v_resultat := jsonb_build_object('issue', 'applique', 'rdvs', jsonb_build_array(salle_instantane(r)));
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, hors_ligne, clic_a, nouveau, resultat)
  values (p_action, v_salle, p_medecin, array[r.id], auth.uid(), 'sans_rendez_vous', 'applique', v_hl, v_clic, v_resultat -> 'rdvs', v_resultat);
  return v_resultat;
end;
$$;

/* ============== Décaler, reporter, transférer, déclarer absent ============== */

/** Change l'heure ou le jour. Sans journal : appelée par les gestes ci-dessous. */
create or replace function salle_poser_deplacement(r rendez_vous, p_date date, p_heure time) returns rendez_vous
language plpgsql security definer set search_path = public as $$
declare n rendez_vous;
begin
  if r.statut not in ('en_attente', 'confirme') then
    raise exception 'Seul un patient pas encore arrivé peut être déplacé.' using errcode = 'check_violation';
  elsif p_date is null or p_heure is null or (p_date, p_heure) = (r.date, r.heure) then
    raise exception 'Choisissez un nouveau créneau.' using errcode = 'check_violation';
  elsif p_date + p_heure < localtimestamp then
    raise exception 'Ce créneau est déjà passé.' using errcode = 'check_violation';
  elsif not creneau_ouvert_medecin(r.medecin_id, p_date, p_heure) then
    raise exception 'Ce créneau n''est plus libre.' using errcode = 'PT409';
  end if;
  update rendez_vous set date = p_date, heure = p_heure, occupe_creneau = true, position_manuelle = null,
    -- Le cabinet choisit l'horaire : une demande devient un rendez-vous confirmé.
    statut = 'confirme',
    heure_initiale = case when p_date = r.date then coalesce(r.heure_initiale, r.heure) end
   where id = r.id returning * into n;
  return n;
end;
$$;

/** Change de médecin. Sans journal : appelée par les gestes ci-dessous. */
create or replace function salle_poser_transfert(
  r rendez_vous, p_vers uuid, p_heure time, p_hors_ligne boolean, p_action uuid, p_clic timestamptz
) returns rendez_vous
language plpgsql security definer set search_path = public as $$
declare
  n rendez_vous;
  v_heure time := r.heure;
  v_occupe boolean;
begin
  if p_vers is null or p_vers = r.medecin_id then
    raise exception 'Choisissez un autre médecin.' using errcode = 'check_violation';
  elsif not (r.statut in ('en_attente', 'confirme', 'present')) then
    raise exception 'Ce patient ne peut plus être transféré.' using errcode = 'check_violation';
  elsif r.date <> current_date and not p_hors_ligne then
    raise exception 'Le transfert concerne les patients du jour.' using errcode = 'check_violation';
  elsif r.lieu = 'domicile' then
    raise exception 'Une visite à domicile ne se transfère pas.' using errcode = 'check_violation';
  -- Un médecin confie ses patients à un confrère de sa salle ; une assistante,
  -- seulement à un médecin qui la lui a confiée.
  elsif auth.uid() is distinct from r.medecin_id and not droit_sur_medecin(p_vers, 'peut_voir_agenda') then
    raise exception 'Ce médecin ne vous est pas confié.' using errcode = '42501';
  elsif salle_active_du_medecin(p_vers) is distinct from salle_active_du_medecin(r.medecin_id)
     or not exists (select 1 from medecins m where m.id = p_vers and m.statut = 'valide') then
    raise exception 'Ce médecin ne reçoit pas dans cette salle.' using errcode = 'check_violation';
  elsif absence_couvre(p_vers, r.date, (p_clic at time zone 'UTC')::time) then
    raise exception 'Ce médecin est absent.' using errcode = 'check_violation';
  end if;

  if r.statut = 'present' then
    -- Heure libre : il la garde. Prise, ou inconnue pendant une coupure : il
    -- passe juste après, sans prendre le créneau.
    v_occupe := not p_hors_ligne and not r.sans_rendez_vous and creneau_ouvert_medecin(p_vers, r.date, r.heure);
  else
    if p_hors_ligne then
      raise exception 'Transférer un patient pas encore arrivé demande la connexion.' using errcode = 'check_violation';
    end if;
    v_heure := coalesce(p_heure, r.heure);
    if v_heure <> r.heure and r.date + v_heure < localtimestamp then
      raise exception 'Ce créneau est déjà passé.' using errcode = 'check_violation';
    elsif not creneau_ouvert_medecin(p_vers, r.date, v_heure) then
      raise exception 'Cette heure est prise : choisissez un créneau libre.' using errcode = 'PT409';
    end if;
    v_occupe := true;
  end if;

  update rendez_vous set
    medecin_id = p_vers, heure = v_heure, occupe_creneau = v_occupe,
    etablissement_id = case when r.etablissement_id is null then null else (select m.etablissement_id from medecins m where m.id = p_vers) end,
    medecin_origine_id = nullif(coalesce(r.medecin_origine_id, r.medecin_id), p_vers),
    heure_initiale = case when v_heure <> r.heure then coalesce(r.heure_initiale, r.heure) else r.heure_initiale end,
    position_manuelle = null, renvoye_fin_a = null
   where id = r.id returning * into n;
  insert into rdv_transferts (rendez_vous_id, de_medecin_id, vers_medecin_id, action_id, fait_par, fait_le)
  values (r.id, r.medecin_id, p_vers, p_action, auth.uid(), p_clic);
  perform ecrire_audit('A transféré un patient à un confrère', 'rendez_vous', r.id,
    jsonb_build_object('de', r.medecin_id, 'vers', p_vers));
  return n;
end;
$$;

/** Décaler (même jour, reste « Attendu ») ou reporter (autre jour). Demande la connexion. */
create or replace function salle_deplacer(p_action uuid, p_rdv uuid, p_date date, p_heure time, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_salle uuid; r rendez_vous; n rendez_vous; v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  select * into r from rendez_vous where id = p_rdv;
  v_salle := salle_ouvrir(r.medecin_id, 'peut_reprogrammer');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;
  select * into r from rendez_vous where id = p_rdv for update;
  if p_version is not null and p_version <> r.version then
    raise exception 'Ce patient vient d''être modifié sur un autre appareil. Vérifiez son statut.' using errcode = 'PT409';
  end if;
  perform set_config('docteur224.salle_attente', '1', true);
  begin
    n := salle_poser_deplacement(r, p_date, p_heure);
  exception when unique_violation or exclusion_violation then
    raise exception 'Ce créneau vient d''être réservé. Choisissez-en un autre.' using errcode = 'PT409';
  end;
  perform set_config('docteur224.salle_attente', '0', true);
  perform salle_programmer_envoi(p_action, r.id, 'deplace');
  v_resultat := jsonb_build_object('issue', 'applique', 'rdvs', jsonb_build_array(salle_instantane(n)));
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, r.medecin_id, array[r.id], auth.uid(), case when p_date = r.date then 'decaler' else 'reporter' end,
          'applique', now(), jsonb_build_array(salle_instantane(r)), v_resultat -> 'rdvs', v_resultat);
  return v_resultat;
end;
$$;

create or replace function salle_transferer(
  p_action uuid, p_rdv uuid, p_vers uuid, p_heure time default null,
  p_clic timestamptz default null, p_version integer default null, p_hors_ligne boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_hl boolean := coalesce(p_hors_ligne, false);
  v_clic timestamptz := salle_heure_clic(p_clic, v_hl);
  v_salle uuid; v_medecin uuid; r rendez_vous; n rendez_vous; v_resultat jsonb;
  v_issue text := 'applique';
begin
  if v_deja is not null then return v_deja; end if;
  select medecin_id into v_medecin from rendez_vous where id = p_rdv;
  v_salle := salle_ouvrir(v_medecin, 'peut_transferer');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;
  select * into r from rendez_vous where id = p_rdv for update;
  if r.medecin_id <> v_medecin or not v_hl and p_version is not null and p_version <> r.version then
    raise exception 'Ce patient vient d''être modifié sur un autre appareil. Vérifiez son statut.' using errcode = 'PT409';
  end if;
  if r.medecin_id = p_vers then
    v_issue := 'deja'; n := r;
  elsif v_hl and salle_rang(r.statut::text) > 1 then
    v_issue := 'ignore'; n := r;
  else
    perform set_config('docteur224.salle_attente', '1', true);
    begin
      n := salle_poser_transfert(r, p_vers, p_heure, v_hl, p_action, v_clic);
    exception when unique_violation or exclusion_violation then
      raise exception 'Ce créneau vient d''être réservé. Choisissez-en un autre.' using errcode = 'PT409';
    end;
    perform set_config('docteur224.salle_attente', '0', true);
    perform salle_programmer_envoi(p_action, r.id, 'transfere');
  end if;
  v_resultat := jsonb_build_object('issue', v_issue, 'rdvs', jsonb_build_array(salle_instantane(n)));
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, hors_ligne, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, v_medecin, array[r.id], auth.uid(), 'transferer', v_issue, v_hl, v_clic,
          jsonb_build_array(salle_instantane(r)), v_resultat -> 'rdvs', v_resultat);
  return v_resultat;
end;
$$;

/*
 * Un médecin s'absente : ses créneaux se ferment en ligne et ses patients sont
 * répartis, en une seule fois. `p_repartition` :
 *   [{"rdv": "…", "vers": "…", "heure": "11:00"}, {"rdv": "…", "date": "…", "heure": "…"}]
 * `vers` transfère, `date` reporte. Un patient non cité reste où il est.
 * Hors connexion, seuls les patients présents sont transférés ; les autres
 * reviennent dans `a_traiter`.
 */
create or replace function salle_declarer_absent(
  p_action uuid, p_medecin uuid, p_repartition jsonb default '[]', p_retour time default null,
  p_clic timestamptz default null, p_hors_ligne boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  v_hl boolean := coalesce(p_hors_ligne, false);
  v_clic timestamptz := salle_heure_clic(p_clic, v_hl);
  v_jour date := (v_clic at time zone 'UTC')::date;
  v_debut time := date_trunc('minute', v_clic at time zone 'UTC')::time;
  v_salle uuid; v_absence uuid; e jsonb; r rendez_vous; n rendez_vous;
  v_ancien jsonb := '[]'; v_nouveau jsonb := '[]'; v_a_traiter jsonb := '[]'; v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  v_salle := salle_ouvrir(p_medecin, 'peut_transferer');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;
  if p_retour is not null and p_retour <= v_debut then
    raise exception 'L''heure de retour doit être plus tard.' using errcode = 'check_violation';
  end if;

  delete from absences where medecin_id = p_medecin and declaree_salle and date_debut = v_jour;
  insert into absences (medecin_id, motif, date_debut, date_fin, heure_debut, heure_fin, declaree_salle, declaree_par)
  values (p_medecin, 'Absence déclarée à l''accueil', v_jour, v_jour,
          case when p_retour is not null then v_debut end, p_retour, true, auth.uid()) returning id into v_absence;

  perform set_config('docteur224.salle_attente', '1', true);
  begin
    for e in select * from jsonb_array_elements(coalesce(p_repartition, '[]')) loop
      select * into r from rendez_vous where id = (e ->> 'rdv')::uuid and medecin_id = p_medecin and date = v_jour for update;
      if not found then
        raise exception 'Un patient de la liste a changé de médecin ou de jour. Vérifiez la répartition.' using errcode = 'PT409';
      end if;
      if v_hl and (r.statut <> 'present' or not e ? 'vers') then
        v_a_traiter := v_a_traiter || to_jsonb(r.id);
        continue;
      end if;
      if e ? 'vers' then
        n := salle_poser_transfert(r, (e ->> 'vers')::uuid, (e ->> 'heure')::time, v_hl, p_action, v_clic);
        perform salle_programmer_envoi(p_action, r.id, 'transfere');
      else
        n := salle_poser_deplacement(r, (e ->> 'date')::date, (e ->> 'heure')::time);
        perform salle_programmer_envoi(p_action, r.id, 'deplace');
      end if;
      v_ancien := v_ancien || salle_instantane(r);
      v_nouveau := v_nouveau || salle_instantane(n);
    end loop;
  exception when unique_violation or exclusion_violation then
    raise exception 'Un des créneaux vient d''être réservé. Vérifiez la répartition.' using errcode = 'PT409';
  end;
  perform set_config('docteur224.salle_attente', '0', true);

  perform ecrire_audit('A déclaré un médecin absent', 'medecin', p_medecin, jsonb_build_object('retour', p_retour));
  v_resultat := jsonb_build_object('issue', 'applique', 'rdvs', v_nouveau, 'absence', v_absence, 'a_traiter', v_a_traiter);
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, hors_ligne, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, p_medecin, array(select (x ->> 'id')::uuid from jsonb_array_elements(v_nouveau) x),
          auth.uid(), 'medecin_absent', 'applique', v_hl, v_clic, v_ancien, v_nouveau, v_resultat);
  return v_resultat;
end;
$$;

/** Le médecin est revenu : ses créneaux rouvrent. Les patients confiés restent où ils sont. */
create or replace function salle_declarer_retour(p_action uuid, p_medecin uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_deja jsonb := salle_deja_recu(p_action); v_salle uuid; v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  v_salle := salle_ouvrir(p_medecin, 'peut_transferer');
  v_deja := salle_deja_recu(p_action);
  if v_deja is not null then return v_deja; end if;
  delete from absences where medecin_id = p_medecin and declaree_salle and date_debut = current_date;
  v_resultat := jsonb_build_object('issue', case when found then 'applique' else 'deja' end, 'rdvs', '[]'::jsonb);
  insert into salle_journal (action_id, salle_id, medecin_id, auteur_id, type, issue, clic_a, resultat)
  values (p_action, v_salle, p_medecin, auth.uid(), 'medecin_retour', v_resultat ->> 'issue', now(), v_resultat);
  return v_resultat;
end;
$$;

/*
 * « Annuler » juste après un geste qui prévient le patient : tout revient comme
 * avant, d'un bloc. Refusé dès qu'un message est parti, ou qu'un des patients a
 * été touché depuis.
 */
create or replace function salle_defaire(p_action uuid, p_cible uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_deja jsonb := salle_deja_recu(p_action);
  j salle_journal; v_salle uuid; a jsonb; v_nouveau jsonb := '[]'; r rendez_vous; v_resultat jsonb;
begin
  if v_deja is not null then return v_deja; end if;
  select * into j from salle_journal where action_id = p_cible;
  if not found or j.type not in ('transferer', 'medecin_absent', 'decaler', 'reporter', 'annuler', 'non_honore') then
    raise exception 'Ce geste ne s''annule pas ainsi.' using errcode = 'check_violation';
  end if;
  v_salle := salle_ouvrir(j.medecin_id, case when j.type in ('transferer', 'medecin_absent') then 'peut_transferer'
    when j.type in ('decaler', 'reporter') then 'peut_reprogrammer' else 'peut_confirmer_annuler' end);
  select * into j from salle_journal where action_id = p_cible for update;
  if j.defait_le is not null or j.issue <> 'applique' then
    raise exception 'Ce geste est déjà annulé.' using errcode = 'check_violation';
  end if;
  perform 1 from salle_envois where action_id = p_cible for update;
  if j.recu_a < now() - interval '10 minutes'
     or exists (select 1 from salle_envois where action_id = p_cible and etat = 'envoye') then
    raise exception 'Trop tard pour annuler : le patient est déjà prévenu.' using errcode = 'PT409';
  end if;
  if exists (
    select 1 from jsonb_array_elements(j.nouveau) n join rendez_vous x on x.id = (n ->> 'id')::uuid
    where x.version <> (n ->> 'version')::int
  ) then
    raise exception 'Un de ces patients a été modifié depuis.' using errcode = 'PT409';
  end if;

  if j.type = 'medecin_absent' then
    delete from absences where id = (j.resultat ->> 'absence')::uuid;
  end if;
  perform set_config('docteur224.salle_attente', '1', true);
  begin
    for a in select * from jsonb_array_elements(j.ancien) loop
      update rendez_vous set
        medecin_id = (a ->> 'medecin_id')::uuid, etablissement_id = (a ->> 'etablissement_id')::uuid,
        date = (a ->> 'date')::date, heure = (a ->> 'heure')::time, statut = (a ->> 'statut')::statut_rdv,
        position_manuelle = (a ->> 'position_manuelle')::numeric, renvoye_fin_a = (a ->> 'renvoye_fin_a')::timestamptz,
        heure_initiale = (a ->> 'heure_initiale')::time, medecin_origine_id = (a ->> 'medecin_origine_id')::uuid,
        occupe_creneau = (a ->> 'occupe_creneau')::boolean,
        motif_annulation = case when j.type = 'annuler' then null else motif_annulation end
       where id = (a ->> 'id')::uuid returning * into r;
      v_nouveau := v_nouveau || salle_instantane(r);
    end loop;
  exception when unique_violation or exclusion_violation then
    raise exception 'Le créneau d''origine vient d''être réservé.' using errcode = 'PT409';
  end;
  perform set_config('docteur224.salle_attente', '0', true);
  update rdv_transferts set annule_le = now() where action_id = p_cible;
  update salle_envois set etat = 'annule', traite_le = now() where action_id = p_cible and etat = 'programme';
  update salle_journal set defait_le = now() where action_id = p_cible;

  v_resultat := jsonb_build_object('issue', 'applique', 'rdvs', v_nouveau);
  insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, clic_a, ancien, nouveau, resultat)
  values (p_action, v_salle, j.medecin_id, j.rdv_ids, auth.uid(), 'defaire', 'applique', now(), j.nouveau, v_nouveau, v_resultat);
  return v_resultat;
end;
$$;

/* ============================ Lire la journée ============================ */

/*
 * Tout ce que l'écran affiche, et rien d'autre : heure, nom, motif, statut.
 * Ni téléphone, ni date de naissance, ni dossier. L'heure du serveur sert à
 * corriger une horloge mal réglée.
 */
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
        'conflit', (select jsonb_build_object('actuel', j.resultat ->> 'actuel', 'propose', j.resultat ->> 'propose')
                      from salle_journal j where j.rdv_ids @> array[rv.id] and j.issue = 'conflit' and j.resolu_le is null
                      order by j.recu_a desc limit 1)
      ) order by rv.heure, rv.id), '[]')
      from rendez_vous rv
      left join utilisateurs u on u.id = rv.patient_id
      left join proches p on p.id = rv.proche_id
      left join patients_sans_compte sc on sc.id = rv.patient_sans_compte_id
      where rv.medecin_id = any (v_medecins) and rv.date = p_date and rv.statut <> 'expiree' and rv.lieu = 'cabinet'));
end;
$$;

/* ======================= Prévenir, 15 secondes après ======================= */

/*
 * Vide la file des messages dus. Appelée par le serveur (tâche de chaque
 * minute, ou relance de la page). Passe par `creer_notification`, comme partout :
 * notification, et e-mail selon les préférences. Les SMS s'y ajouteront.
 * Un message dont le statut a changé entre-temps ne part pas.
 */
create or replace function vider_envois_salle(p_limite integer default 50) returns integer
language plpgsql security definer set search_path = public as $$
declare e salle_envois; r rendez_vous; v_quand text; v_medecin text; v_lien text; v_titulaire uuid; v_nb integer := 0; v_ok boolean;
begin
  for e in select * from salle_envois where etat = 'programme' and programme_pour <= now()
            order by programme_pour limit p_limite for update skip locked loop
    select * into r from rendez_vous where id = e.rendez_vous_id;
    v_ok := case e.type when 'annule' then r.statut = 'annule' when 'absent' then r.statut = 'absent'
                        else r.statut in ('en_attente', 'confirme', 'present') end;
    if v_ok then
      v_quand := date_lisible(r.date, r.heure); v_medecin := nom_medecin(r.medecin_id);
      v_lien := '/mes-rendez-vous/' || r.id; v_titulaire := titulaire_abonnement_medecin(r.medecin_id);
      case e.type
        when 'transfere' then
          perform creer_notification(r.patient_id, 'rdv_reprogramme', 'Votre rendez-vous change de médecin',
            v_medecin || ' vous recevra, le ' || v_quand || '.', v_lien, 'rendez_vous', r.id, v_titulaire);
          perform creer_notification(r.medecin_id, 'rdv_nouveau', 'Un confrère vous confie un patient',
            'Le ' || v_quand || '.', '/espace-medecin/agenda', 'rendez_vous', r.id);
        when 'deplace' then
          perform creer_notification(r.patient_id, 'rdv_reprogramme', 'Rendez-vous déplacé',
            v_medecin || ' — désormais le ' || v_quand || '.', v_lien, 'rendez_vous', r.id, v_titulaire);
          perform creer_notification(r.medecin_id, 'rdv_reprogramme', 'Rendez-vous déplacé',
            'Désormais le ' || v_quand || '.', '/espace-medecin/agenda', 'rendez_vous', r.id);
        when 'annule' then
          perform creer_notification(r.patient_id, 'rdv_annule', 'Rendez-vous annulé',
            v_medecin || ' — le ' || v_quand || '.', v_lien, 'rendez_vous', r.id, v_titulaire);
          perform creer_notification(r.medecin_id, 'rdv_annule', 'Rendez-vous annulé',
            'Le ' || v_quand || '.', '/espace-medecin/agenda', 'rendez_vous', r.id);
        else
          perform creer_notification(r.patient_id, 'rdv_absent', 'Absence constatée',
            'Vous ne vous êtes pas présenté(e) au rendez-vous avec ' || v_medecin || ' du ' || v_quand || '.',
            v_lien, 'rendez_vous', r.id, v_titulaire);
      end case;
      v_nb := v_nb + 1;
    end if;
    update salle_envois set etat = case when v_ok then 'envoye' else 'annule' end, traite_le = now() where id = e.id;
  end loop;
  return v_nb;
end;
$$;

/* =================== La page « Rendez-vous », accordée =================== */

CREATE OR REPLACE FUNCTION public.qualifier_rdv(p_rdv_id uuid, p_statut text, p_correction boolean DEFAULT false, p_motif text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r rendez_vous;
  v_ancien statut_rdv;
  v_beneficiaire text;
  v_motif text := nullif(trim(coalesce(p_motif, '')), '');
  v_salle uuid;
  v_avant jsonb;
begin
  -- 0094 : qualifier est un acte humain, journalisé nominativement.
  if auth.uid() is null then
    raise exception 'Connectez-vous pour qualifier un rendez-vous.'
      using errcode = '42501';
  end if;

  if p_statut not in ('present', 'honore', 'absent') then
    raise exception 'Qualification inconnue : %', coalesce(p_statut, 'néant');
  end if;

  -- 0114 : même tour de rôle que la salle d'attente, et dans le même ordre
  -- (la salle d'abord, la ligne ensuite), sinon deux gestes se bloqueraient.
  select salle_active_du_medecin(rv.medecin_id) into v_salle from rendez_vous rv where rv.id = p_rdv_id;
  if v_salle is not null then
    perform salle_verrou(v_salle);
  end if;

  select * into r from rendez_vous where id = p_rdv_id for update;
  if not found then
    raise exception 'Rendez-vous introuvable.';
  end if;
  -- Le médecin, ou son assistant (le secrétariat). Personne d'autre.
  if r.medecin_id is distinct from auth.uid()
     and not (
       r.medecin_id is not distinct from medecin_de_assistant()
       and assistant_a_permission('peut_confirmer_annuler')
     )
     -- 0114 : ou l'assistante d'un autre de ses médecins.
     and not droit_sur_medecin(r.medecin_id, 'peut_confirmer_annuler') then
    raise exception 'Ce rendez-vous n''est pas le vôtre.';
  end if;

  v_ancien := r.statut;

  -- Une annulation est un fait, pas une attente : elle ne se qualifie pas.
  if v_ancien = 'annule' then
    raise exception 'Un rendez-vous annulé ne se qualifie pas.';
  end if;

  -- « Honoré » et « absent » ne se posent qu'APRÈS l'heure : avant, les deux
  -- sont des suppositions. Guinée : la base tourne en UTC, qui est l'heure
  -- locale ; `localtimestamp` compare une date + une heure, sans fuseau.
  -- 0114 : sauf « honoré » pour un patient déjà entré, reçu en avance.
  if p_statut in ('honore', 'absent') and (r.date + r.heure) > localtimestamp
     and not (p_statut = 'honore' and v_ancien = 'en_consultation') then
    raise exception 'Ce rendez-vous n''a pas encore eu lieu.';
  end if;

  -- 0096 : « présent » se constate à l'accueil, le jour même — jamais pour un
  -- rendez-vous à venir. Les jours passés restent ouverts (rattrapage).
  if p_statut = 'present' and r.date > current_date then
    raise exception
      'Ce rendez-vous n''est pas pour aujourd''hui : « présent » se marque à l''arrivée du patient.';
  end if;

  -- Transitions contrôlées. La correction explicite lève la garde pour
  -- revenir sur une erreur — et elle seule.
  if not p_correction
     and v_ancien in ('present', 'honore', 'absent', 'appele', 'en_consultation', 'parti')
     and not (v_ancien = 'present' and p_statut in ('honore', 'absent'))
     and not (v_ancien in ('appele', 'en_consultation') and p_statut = 'honore') then
    raise exception 'Transition non autorisée (% → %). Passez par la correction.',
      v_ancien, p_statut;
  end if;

  -- Statut inchangé : rien à écrire, et surtout aucune seconde notification.
  if v_ancien = p_statut::statut_rdv then
    return;
  end if;

  -- 0114 : quand la salle d'attente est active, un patient venu ne devient pas
  -- « non honoré ». Il est « parti ». La correction d'une erreur reste possible.
  if v_salle is not null and not p_correction
     and p_statut = 'absent' and v_ancien = 'present' and r.arrive_a is not null then
    raise exception 'Ce patient est venu : marquez-le « Parti » depuis la salle d''attente.';
  end if;
  v_avant := salle_instantane(r);

  -- Le garde `rdv_garde_colonnes` refuse ces trois statuts en écriture
  -- directe : ce drapeau dit que la décision vient d'être prise ici.
  perform set_config('docteur224.qualification_rdv', '1', true);
  update rendez_vous set statut = p_statut::statut_rdv where id = r.id;
  perform set_config('docteur224.qualification_rdv', '0', true);

  -- 0114 : le journal de la salle connaît aussi les gestes faits ici.
  if v_salle is not null then
    insert into salle_journal (action_id, salle_id, medecin_id, rdv_ids, auteur_id, type, issue, clic_a, ancien, nouveau, resultat)
    select gen_random_uuid(), v_salle, rv.medecin_id, array[rv.id], auth.uid(),
           case when p_correction then 'corriger' when p_statut = 'present' then 'arriver'
                when p_statut = 'honore' then 'terminer' else 'non_honore' end,
           'applique', now(), jsonb_build_array(v_avant), jsonb_build_array(salle_instantane(rv)), '{}'
      from rendez_vous rv where rv.id = r.id;
  end if;

  select coalesce(
    (select u.prenom || ' ' || u.nom from utilisateurs u where u.id = r.patient_id),
    (select p.prenom || ' ' || p.nom from proches p where p.id = r.proche_id),
    (select s.prenom || ' ' || s.nom from patients_sans_compte s where s.id = r.patient_sans_compte_id),
    'Patient'
  ) into v_beneficiaire;

  perform ecrire_audit(
    case
      when p_correction then 'A corrigé le statut d''un rendez-vous'
      when p_statut = 'present' then 'A marqué un patient présent'
      when p_statut = 'honore' then 'A marqué un rendez-vous comme honoré'
      else 'A marqué un patient absent'
    end,
    'rendez_vous', r.id,
    jsonb_build_object(
      'cible', v_beneficiaire || ' · ' || r.date || ' ' || to_char(r.heure, 'HH24:MI'),
      'ancien', v_ancien,
      'nouveau', p_statut,
      'correction', p_correction,
      'motif', v_motif
    )
  );
end;
$function$;

/* ======================= Droits d'exécution ======================= */

do $$
declare f record;
begin
  -- Tout est fermé, puis on ouvre aux comptes connectés les seuls gestes.
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and (p.proname like 'salle\_%' or p.proname = 'vider_envois_salle') loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.proname in ('salle_agir', 'salle_instantane', 'salle_rang', 'salle_deja_recu', 'salle_ouvrir', 'salle_heure_clic',
                     'salle_programmer_envoi', 'salle_poser_deplacement', 'salle_poser_transfert', 'salle_verrou',
                     'salle_prochain_ticket', 'vider_envois_salle') then
      execute format('revoke execute on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
