-- 0116 : salle d'attente, ce que les écrans lisent
--
-- 1. L'assistante voit et traite aussi les rendez-vous de ses AUTRES médecins.
--    Par fonctions : les policies de lecture existantes ne sont pas élargies.
-- 2. Les réglages d'une salle, en une lecture.
-- 3. Une invitation se voit : notification à l'arrivée, puis à la réponse.
--
-- Rien n'est supprimé. Sans second médecin ni salle active, rien ne change.

/* ================= 1. Les médecins de la personne connectée ================= */

/**
 * Tous les médecins de l'assistante connectée, invitations comprises, ou le
 * médecin lui-même. `salle` : null tant qu'aucune salle n'est active pour lui.
 */
create or replace function mes_medecins() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x || jsonb_build_object('salle', case when x ->> 'statut' = 'accepte' then (
      select jsonb_build_object('id', s.id, 'retard_min', s.retard_min) from salles_attente s
       where s.id = salle_active_du_medecin((x ->> 'id')::uuid)) end)
    order by x ->> 'statut', (x ->> 'principal')::boolean desc, x ->> 'nom'), '[]') from (
    select jsonb_build_object('id', a.medecin_id, 'nom', nom_medecin(a.medecin_id), 'principal', true,
             'statut', 'accepte', 'droits', to_jsonb(a) - 'id' - 'medecin_id') x
      from assistants a where a.id = auth.uid()
    union all
    select jsonb_build_object('id', l.medecin_id, 'nom', nom_medecin(l.medecin_id), 'principal', false,
             'statut', l.statut,
             'droits', to_jsonb(l) - 'assistant_id' - 'medecin_id' - 'statut' - 'invite_le' - 'accepte_le')
      from assistant_medecins l where l.assistant_id = auth.uid()
    union all
    select jsonb_build_object('id', m.id, 'nom', nom_medecin(m.id), 'principal', true, 'statut', 'accepte', 'droits', '{}'::jsonb)
      from medecins m where m.id = auth.uid()
  ) t;
$$;

/** Les assistantes qui servent ce médecin EN PLUS de leur médecin principal. */
create or replace function mon_equipe_en_plus() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_medecin uuid := exiger_medecin();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', u.id, 'nom', coalesce(u.nom, ''), 'prenom', coalesce(u.prenom, ''), 'email', u.email,
      'compte', u.statut, 'statut', l.statut,
      'droits', to_jsonb(l) - 'assistant_id' - 'medecin_id' - 'statut' - 'invite_le' - 'accepte_le'
    ) order by u.prenom, u.nom), '[]')
    from assistant_medecins l join utilisateurs u on u.id = l.assistant_id
    where l.medecin_id = v_medecin and u.statut <> 'supprime');
end;
$$;

/* ================= 2. Les rendez-vous d'un médecin confié ================= */

/**
 * L'agenda d'un médecin pour une de ses assistantes : heure, nom, motif, statut,
 * et de quoi calculer les créneaux libres. Ni téléphone, ni adresse, ni dossier.
 */
create or replace function agenda_confie(p_medecin uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not droit_sur_medecin(p_medecin, 'peut_voir_agenda') then
    raise exception 'Vous n''avez pas ce droit pour ce médecin.' using errcode = '42501';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin - p_debut > 62 then
    raise exception 'Période trop longue.' using errcode = 'check_violation';
  end if;
  return jsonb_build_object(
    'plages', (select coalesce(jsonb_agg(jsonb_build_object('jour_semaine', h.jour_semaine,
                 'heure_debut', h.heure_debut, 'heure_fin', h.heure_fin)), '[]') from horaires_types h where h.medecin_id = p_medecin),
    'exceptions', (select coalesce(jsonb_agg(jsonb_build_object('date', e.date, 'heure', to_char(e.heure, 'HH24:MI'), 'etat', e.etat)), '[]')
                     from creneaux_exceptions e where e.medecin_id = p_medecin and e.date between p_debut and p_fin),
    'absences', (select coalesce(jsonb_agg(jsonb_build_object('date_debut', a.date_debut, 'date_fin', a.date_fin,
                   'jour_semaine', a.jour_semaine, 'heure_debut', a.heure_debut, 'heure_fin', a.heure_fin)), '[]')
                   from absences a where a.medecin_id = p_medecin),
    'rdvs', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', rv.id, 'date', rv.date, 'heure', to_char(rv.heure, 'HH24:MI'), 'motif', coalesce(rv.motif, ''),
        'statut', rv.statut, 'lieu', rv.lieu,
        'beneficiaire', coalesce(nullif(btrim(concat_ws(' ', coalesce(u.prenom, p.prenom, sc.prenom), coalesce(u.nom, p.nom, sc.nom))), ''), 'Patient')
      ) order by rv.date, rv.heure, rv.id), '[]')
      from rendez_vous rv
      left join utilisateurs u on u.id = rv.patient_id
      left join proches p on p.id = rv.proche_id
      left join patients_sans_compte sc on sc.id = rv.patient_sans_compte_id
      where rv.medecin_id = p_medecin and rv.date between p_debut and p_fin));
end;
$$;

/** Date, heure et statut d'un rendez-vous confié : ce que relisent les routes avant d'agir. */
create or replace function rdv_confie(p_rdv uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', r.id, 'date', r.date, 'heure', to_char(r.heure, 'HH24:MI'), 'statut', r.statut)
    from rendez_vous r where r.id = p_rdv and droit_sur_medecin(r.medecin_id, 'peut_voir_agenda');
$$;

/**
 * Confirmer, annuler ou déplacer, hors de la salle d'attente. L'écriture passe
 * par les mêmes déclencheurs que pour le médecin principal : mêmes contrôles,
 * mêmes notifications.
 */
create or replace function modifier_rdv_confie(
  p_rdv uuid, p_geste text, p_motif text default null, p_date date default null, p_heure time default null
) returns void
language plpgsql security definer set search_path = public as $$
declare r rendez_vous; v_medecin uuid; v_salle uuid;
begin
  if p_geste is null or p_geste not in ('confirmer', 'annuler', 'deplacer') then
    raise exception 'Geste inconnu.' using errcode = 'check_violation';
  end if;
  select medecin_id into v_medecin from rendez_vous where id = p_rdv;
  if v_medecin is null
     or not droit_sur_medecin(v_medecin, case p_geste when 'deplacer' then 'peut_reprogrammer' else 'peut_confirmer_annuler' end) then
    raise exception 'Vous n''avez pas ce droit pour ce rendez-vous.' using errcode = '42501';
  end if;
  -- Même tour de rôle que la salle d'attente : la salle d'abord, la ligne ensuite.
  v_salle := salle_active_du_medecin(v_medecin);
  if v_salle is not null then perform salle_verrou(v_salle); end if;
  select * into r from rendez_vous where id = p_rdv for update;
  if r.medecin_id is distinct from v_medecin then
    raise exception 'Ce patient vient de changer de médecin.' using errcode = 'PT409';
  elsif r.statut not in ('en_attente', 'confirme') then
    raise exception 'Ce rendez-vous a changé de statut. Actualisez la page.' using errcode = 'PT409';
  end if;

  if p_geste = 'confirmer' then
    if r.date + r.heure <= localtimestamp then
      raise exception 'Ce rendez-vous est passé : qualifiez-le plutôt (honoré ou absent).' using errcode = 'check_violation';
    end if;
    update rendez_vous set statut = 'confirme' where id = r.id;
  elsif p_geste = 'annuler' then
    update rendez_vous set statut = 'annule', motif_annulation = left(btrim(p_motif), 300) where id = r.id;
  else
    if p_date is null or p_heure is null then
      raise exception 'Choisissez un nouveau créneau.' using errcode = 'check_violation';
    end if;
    update rendez_vous set date = p_date, heure = p_heure where id = r.id;
  end if;
end;
$$;

/** Retrouver un patient déjà suivi, pour ne pas ouvrir une seconde fiche à son nom. */
create or replace function salle_chercher_patient(p_medecin uuid, p_recherche text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_q text := btrim(coalesce(p_recherche, ''));
begin
  if not droit_sur_medecin(p_medecin, 'peut_creer_rdv') then
    raise exception 'Vous n''avez pas ce droit pour ce médecin.' using errcode = '42501';
  end if;
  if length(v_q) < 2 then return '[]'; end if;
  -- « % » et « _ » saisis sont des caractères comme les autres.
  v_q := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return (
    select coalesce(jsonb_agg(to_jsonb(t) order by t.nom, t.prenom), '[]') from (
      select * from (
        select distinct 'c-' || u.id as cle, coalesce(u.prenom, '') as prenom, coalesce(u.nom, '') as nom,
               right(regexp_replace(coalesce(u.telephone, ''), '\D', '', 'g'), 2) as fin_telephone
          from rendez_vous rv join utilisateurs u on u.id = rv.patient_id
         where rv.medecin_id = p_medecin and u.statut <> 'supprime'
        union
        select 'p-' || p.id, p.prenom, p.nom, ''
          from rendez_vous rv join proches p on p.id = rv.proche_id where rv.medecin_id = p_medecin
        union
        select 's-' || s.id, s.prenom, s.nom, right(regexp_replace(coalesce(s.telephone, ''), '\D', '', 'g'), 2)
          from patients_sans_compte s where s.medecin_id = p_medecin
      ) x
      where x.prenom || ' ' || x.nom ilike v_q or x.nom || ' ' || x.prenom ilike v_q
      order by x.nom, x.prenom limit 8
    ) t);
end;
$$;

/* ========================= 3. Les réglages d'une salle ========================= */

/**
 * Pour le gestionnaire (`p_etablissement`) : sa salle et tous ses médecins.
 * Pour un médecin : la salle où il reçoit, et les invitations de confrères.
 */
create or replace function salle_reglages(p_etablissement uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s salles_attente; v_etab uuid; v_medecins jsonb;
begin
  if p_etablissement is not null then
    if not compte_actif() or not exists (
      select 1 from etablissements e where e.id = p_etablissement and e.gestionnaire_id = auth.uid()) then
      raise exception 'Réservé au gestionnaire de l''établissement.' using errcode = '42501';
    end if;
    select * into s from salles_attente where etablissement_id = p_etablissement;
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'nom', nom_medecin(m.id), 'statut', 'accepte',
             'cabinet', sm.cabinet, 'ordre', coalesce(sm.ordre, 'rdv')) order by nom_medecin(m.id)), '[]') into v_medecins
      from medecins m left join salle_medecins sm on sm.medecin_id = m.id and sm.salle_id = s.id
     where m.etablissement_id = p_etablissement and m.statut = 'valide';
  else
    perform exiger_medecin();
    select etablissement_id into v_etab from medecins where id = auth.uid();
    select * into s from salles_attente where id = salle_du_medecin(auth.uid());
    -- La liste des confrères n'appartient qu'à qui règle la salle.
    select coalesce(jsonb_agg(jsonb_build_object('id', sm.medecin_id, 'nom', nom_medecin(sm.medecin_id), 'statut', sm.statut,
             'cabinet', sm.cabinet, 'ordre', sm.ordre) order by sm.medecin_id <> auth.uid(), nom_medecin(sm.medecin_id)), '[]') into v_medecins
      from salle_medecins sm
     where sm.salle_id = s.id and (sm.medecin_id = auth.uid() or s.proprietaire_id = auth.uid());
  end if;
  return jsonb_build_object(
    'salle', case when s.id is not null then to_jsonb(s) - 'cree_le' - 'proprietaire_id' - 'etablissement_id' end,
    'administrable', p_etablissement is not null or (v_etab is null and (s.id is null or s.proprietaire_id = auth.uid())),
    'etablissement', v_etab is not null,
    'medecins', v_medecins,
    'invitations', case when p_etablissement is null then (
      select coalesce(jsonb_agg(jsonb_build_object('salle_id', x.id, 'nom', x.nom, 'de', nom_medecin(x.proprietaire_id))), '[]')
        from salle_medecins sm join salles_attente x on x.id = sm.salle_id
       where sm.medecin_id = auth.uid() and sm.statut = 'invite') else '[]'::jsonb end);
end;
$$;

/* ======================== 4. Prévenir les personnes invitées ======================== */

create or replace function trg_notifier_invitation_assistante() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.statut = 'invite' then
    perform creer_notification(new.assistant_id, 'invitation_recue', 'Un médecin vous invite',
      nom_medecin(new.medecin_id) || ' vous propose de rejoindre son équipe.', '/espace-assistant/compte', 'assistant', new.medecin_id);
  elsif tg_op = 'UPDATE' and new.statut = 'accepte' and old.statut = 'invite' then
    perform creer_notification(new.medecin_id, 'invitation_reponse', 'Invitation acceptée',
      (select concat_ws(' ', prenom, nom) from utilisateurs where id = new.assistant_id) || ' a rejoint votre équipe.',
      '/espace-medecin/equipe', 'assistant', new.assistant_id);
  end if;
  return null;
end;
$$;
drop trigger if exists assistant_medecins_notifie on assistant_medecins;
create trigger assistant_medecins_notifie after insert or update of statut on assistant_medecins
  for each row execute function trg_notifier_invitation_assistante();

create or replace function trg_notifier_invitation_salle() returns trigger
language plpgsql security definer set search_path = public as $$
declare s salles_attente;
begin
  select * into s from salles_attente where id = new.salle_id;
  if tg_op = 'INSERT' and new.statut = 'invite' then
    perform creer_notification(new.medecin_id, 'invitation_recue', 'Un confrère vous invite',
      nom_medecin(s.proprietaire_id) || ' vous propose de partager sa salle d''attente.', '/espace-medecin/salle-attente', 'salle', s.id);
  elsif tg_op = 'UPDATE' and new.statut = 'accepte' and old.statut = 'invite' then
    perform creer_notification(s.proprietaire_id, 'invitation_reponse', 'Invitation acceptée',
      nom_medecin(new.medecin_id) || ' partage maintenant votre salle d''attente.', '/espace-medecin/salle-attente', 'salle', s.id);
  end if;
  return null;
end;
$$;
drop trigger if exists salle_medecins_notifie on salle_medecins;
create trigger salle_medecins_notifie after insert or update of statut on salle_medecins
  for each row execute function trg_notifier_invitation_salle();

-- Les nouveaux rendez-vous d'un médecin s'annoncent à toutes ses assistantes.
CREATE OR REPLACE FUNCTION public.notifier_assistants(p_medecin uuid, p_type text, p_titre text, p_corps text, p_lien text, p_source_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a record;
begin
  for a in
    select s.id from (
      select x.id from assistants x where x.medecin_id = p_medecin and x.peut_voir_agenda
      union
      -- 0116 : et celles dont il n'est pas le médecin principal.
      select l.assistant_id from assistant_medecins l
       where l.medecin_id = p_medecin and l.statut = 'accepte' and l.peut_voir_agenda
    ) s
    join utilisateurs u on u.id = s.id
    where u.statut = 'actif'
      and not u.suspendu_par_admin
  loop
    perform creer_notification(a.id, p_type, p_titre, p_corps, p_lien, 'rendez_vous', p_source_id);
  end loop;
end;
$function$;

/* ================ 5. La garde connaît l'assistante d'un autre médecin ================ */

CREATE OR REPLACE FUNCTION public.garde_rendez_vous()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_titulaire boolean;  -- le praticien lui-même, ou l'administration
  v_assistant boolean;  -- le secrétariat de ce praticien
  v_confie boolean;     -- 0116 : le secrétariat, quand ce médecin n'est pas le principal
  v_pro boolean;
  v_qualification boolean;
begin
  -- Contextes serveur (clé de service) : fermeture de compte qui annule les
  -- rendez-vous à venir, drains, amorçage.
  if auth.uid() is null then
    return new;
  end if;

  -- 0110 : les fonctions de la salle d'attente ont déjà contrôlé le droit et
  -- la transition. Ce drapeau ne vit que le temps de leur transaction, et
  -- aucun client ne peut le poser.
  if coalesce(current_setting('docteur224.salle_attente', true), '') = '1' then
    return new;
  end if;

  v_titulaire := est_admin() or old.medecin_id = auth.uid();
  v_assistant := not v_titulaire
             and old.medecin_id is not distinct from medecin_de_assistant();
  v_confie := not v_titulaire and not v_assistant and exists (
    select 1 from assistant_medecins l
     where l.assistant_id = auth.uid() and l.medecin_id = old.medecin_id and l.statut = 'accepte');
  v_pro := v_titulaire or v_assistant or v_confie;
  v_qualification := coalesce(current_setting('docteur224.qualification_rdv', true), '') = '1';

  /* ----- Permissions du secrétariat ----- */
  if (v_assistant or v_confie)
     and (new.date, new.heure) is distinct from (old.date, old.heure)
     and not (case when v_confie then droit_sur_medecin(old.medecin_id, 'peut_reprogrammer')
                  else assistant_a_permission('peut_reprogrammer') end) then
    raise exception
      'La permission « Reprogrammer les rendez-vous » ne vous a pas été accordée.'
      using errcode = '42501';
  end if;

  if (v_assistant or v_confie)
     and new.statut is distinct from old.statut
     and not (case when v_confie then droit_sur_medecin(old.medecin_id, 'peut_confirmer_annuler')
                  else assistant_a_permission('peut_confirmer_annuler') end) then
    raise exception
      'La permission « Confirmer / annuler les rendez-vous » ne vous a pas été accordée.'
      using errcode = '42501';
  end if;

  /* ----- Colonnes d'identité ----- */
  if (new.medecin_id, new.patient_id, new.proche_id, new.patient_sans_compte_id,
      new.reserve_par, new.reserve_par_role, new.source,
      new.etablissement_id, new.cree_le)
     is distinct from
     (old.medecin_id, old.patient_id, old.proche_id, old.patient_sans_compte_id,
      old.reserve_par, old.reserve_par_role, old.source,
      old.etablissement_id, old.cree_le)
  then
    raise exception
      'Le praticien et le bénéficiaire d''un rendez-vous ne se changent pas : annulez et reprenez un rendez-vous.'
      using errcode = '42501';
  end if;

  /* ----- Déplacement ----- */
  if (new.date, new.heure) is distinct from (old.date, old.heure)
     and (new.date + new.heure) < localtimestamp then
    raise exception 'Ce créneau est déjà passé.'
      using errcode = 'check_violation';
  end if;

  /* ----- Déplacement de dernière minute ----- (0099)
   *
   * Un rendez-vous qui commence dans moins d'une heure ne se déplace plus
   * depuis l'espace patient : à ce stade le créneau est engagé, et le
   * libérer à la dernière seconde revient à poser un lapin déguisé. Le
   * cabinet, lui, garde la main pour les vrais imprévus.
   */
  if (new.date, new.heure) is distinct from (old.date, old.heure)
     and not v_pro
     and (old.date + old.heure) < localtimestamp + interval '1 hour' then
    raise exception
      'À moins d''une heure du rendez-vous, il ne se modifie plus en ligne : contactez le cabinet.'
      using errcode = '42501';
  end if;

  /* ----- Statut ----- */
  if new.statut is not distinct from old.statut then
    return new;
  end if;

  if v_qualification then
    return new;
  end if;

  if old.statut = 'annule' then
    raise exception
      'Un rendez-vous annulé ne se reprend pas : prenez un nouveau rendez-vous.'
      using errcode = '42501';
  end if;

  if new.statut::text in ('present', 'honore', 'absent', 'appele', 'en_consultation', 'parti') then
    raise exception
      'La présence se marque depuis l''agenda du praticien (présent, honoré, non honoré).'
      using errcode = '42501';
  end if;

  if old.statut::text in ('present', 'honore', 'absent', 'appele', 'en_consultation', 'parti') then
    raise exception
      'Ce rendez-vous a déjà été qualifié : passez par la correction depuis l''agenda.'
      using errcode = '42501';
  end if;

  if new.statut = 'confirme' and not v_pro then
    raise exception
      'La confirmation d''un rendez-vous revient au praticien ou à son secrétariat.'
      using errcode = '42501';
  end if;

  /* ----- Annuler à moins d'une heure ----- (0099, élargit la 0094)
   *
   * Le patient pouvait annuler jusqu'à l'heure du début. On ferme une heure
   * avant : un créneau libéré à la dernière minute ne retrouve plus preneur,
   * et effacerait l'absence qu'on s'apprêtait à constater. Après l'heure, ou
   * dans l'heure qui précède, seul le cabinet tranche : il reste joignable au
   * téléphone, et peut encore proposer la place à un autre.
   */
  if new.statut = 'annule'
     and (old.date + old.heure) < localtimestamp + interval '1 hour'
     and not v_pro then
    raise exception
      'À moins d''une heure du rendez-vous (ou s''il est passé), il ne s''annule plus en ligne : contactez le cabinet, qui pourra encore le libérer.'
      using errcode = '42501';
  end if;

  /* ----- Le motif d'annulation ----- (0096) */
  if new.statut = 'annule'
     and v_pro
     and coalesce(btrim(new.motif_annulation), '') = '' then
    raise exception
      'Indiquez le motif de l''annulation : sans lui, personne ne saura plus si le patient s''était décommandé.'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

/* ======================= Droits d'exécution ======================= */

do $$
declare f text;
begin
  foreach f in array array['trg_notifier_invitation_assistante()', 'trg_notifier_invitation_salle()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'mes_medecins()', 'mon_equipe_en_plus()', 'agenda_confie(uuid,date,date)', 'rdv_confie(uuid)',
    'modifier_rdv_confie(uuid,text,text,date,time)', 'salle_chercher_patient(uuid,text)', 'salle_reglages(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
