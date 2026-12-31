-- Retour en arrière de la migration 0118 (organiser la journée).
-- Les quatre fonctions reprennent leur version de la 0114. Les colonnes ajoutées
-- restent, avec les accords notés : elles ne gênent rien.
begin;
drop function if exists salle_accord_sms(uuid, boolean);
drop function if exists salle_destinations(uuid, date);
drop function if exists reserver_sms_salle(integer);
drop function if exists marquer_sms_salle(uuid, text, text);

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
commit;
