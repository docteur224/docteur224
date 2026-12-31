-- Retour en arrière de la migration 0119 (fin de journée).
-- salle_journee reprend sa version de la 0118. Les tables restent, avec les
-- coupures signalées : elles ne gênent rien. Les « Non honoré » déjà passés à
-- minuit restent, corrigeables un par un.
begin;
drop trigger if exists salle_ouverture on salles_attente;
drop trigger if exists salle_conflit_message on salle_journal;
drop function if exists noter_ouverture_salle();
drop function if exists retenir_message_en_conflit();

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
         order by rv.id, j.clic_a desc) t));
end;
$$;

drop function if exists salle_presence();
drop function if exists salle_finir(uuid, uuid, text, timestamptz, integer, boolean);
drop function if exists salle_signaler_coupure(uuid, uuid, boolean, timestamptz, boolean);
drop function if exists salle_fin_de_journee(uuid[]);
drop function if exists salle_passer_minuit();
drop function if exists salle_anonymiser(integer);
drop function if exists salle_sans_identite(jsonb);
drop function if exists salle_coupure_du_jour(uuid, date);
drop function if exists salle_coupure_min(uuid, date, timestamptz);
commit;
