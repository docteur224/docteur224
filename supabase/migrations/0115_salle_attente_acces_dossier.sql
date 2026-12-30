-- 0115 : le dossier après un transfert
--
-- L'accès d'un médecin vient d'un rendez-vous avec le patient. Transférer le
-- rendez-vous déplacerait donc l'accès : le premier médecin perdrait un patient
-- qu'il peut très bien revoir demain. Ici, un transfert COMPTE comme un
-- rendez-vous pour celui qui a confié le patient. Il garde le dossier et ses
-- notes, pour toujours.
--
-- Le nouveau médecin suit le chemin habituel : il a un rendez-vous. Les notes
-- privées restent à leur auteur (policies `sel_notes_auteur`, inchangées).
-- L'assistante n'obtient aucun accès au dossier (0106, inchangée).

/** Ce médecin a-t-il confié ce patient à un confrère ? */
create or replace function a_confie_patient(
  p_medecin uuid, p_patient uuid, p_proche uuid, p_sans_compte uuid
) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from rdv_transferts t join rendez_vous rv on rv.id = t.rendez_vous_id
    where t.de_medecin_id = p_medecin and t.annule_le is null
      and (rv.patient_id = p_patient or rv.proche_id = p_proche or rv.patient_sans_compte_id = p_sans_compte));
$$;

/** Une fiche sans compte : son cabinet, le confrère qui l'a reçue, ou celui qui l'a confiée. */
create or replace function medecin_suit_fiche(p_medecin uuid, p_sans_compte uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_medecin is not null and (
    exists (select 1 from patients_sans_compte s where s.id = p_sans_compte and s.medecin_id = p_medecin)
    or exists (select 1 from rendez_vous rv where rv.patient_sans_compte_id = p_sans_compte and rv.medecin_id = p_medecin)
    or a_confie_patient(p_medecin, null, null, p_sans_compte));
$$;

create or replace function medecin_suit_proche(p_medecin uuid, p_proche uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_medecin is not null and (
    exists (select 1 from rendez_vous rv where rv.proche_id = p_proche and rv.medecin_id = p_medecin)
    or a_confie_patient(p_medecin, null, p_proche, null));
$$;

CREATE OR REPLACE FUNCTION public.medecin_a_rdv_avec_patient(p_medecin_id uuid, p_patient_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from rendez_vous rv
    where rv.medecin_id = p_medecin_id
      and (rv.patient_id = p_patient_id
           or rv.proche_id in (select id from proches where patient_id = p_patient_id))
  )
  -- 0115 : confier un patient n'est pas le perdre.
  or a_confie_patient(p_medecin_id, p_patient_id, null, null)
  or exists (
    select 1 from proches p
    where p.patient_id = p_patient_id and a_confie_patient(p_medecin_id, null, p.id, null)
  );
$function$;

CREATE OR REPLACE FUNCTION public.medecin_suit_beneficiaire(p_medecin_id uuid, p_patient_id uuid, p_proche_id uuid, p_sans_compte_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_medecin_id is null then false
    when p_patient_id is not null then medecin_a_rdv_avec_patient(p_medecin_id, p_patient_id)
    when p_proche_id is not null then medecin_suit_proche(p_medecin_id, p_proche_id)
    when p_sans_compte_id is not null then medecin_suit_fiche(p_medecin_id, p_sans_compte_id)
    else false
  end;
$function$;

CREATE OR REPLACE FUNCTION public.verifier_ecriture_clinique(p_patient_id uuid, p_proche_id uuid, p_sans_compte_id uuid, p_rendez_vous_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role role_utilisateur;
begin
  select role into v_role from utilisateurs where id = auth.uid();
  if v_role is distinct from 'medecin' then
    raise exception 'Seul le médecin renseigne le dossier clinique.';
  end if;
  if num_nonnulls(p_patient_id, p_proche_id, p_sans_compte_id) <> 1 then
    raise exception 'Désignez un patient, et un seul.';
  end if;
  if not medecin_suit_beneficiaire(auth.uid(), p_patient_id, p_proche_id, p_sans_compte_id) then
    raise exception 'Ce patient n''est pas dans votre patientèle.';
  end if;
  if p_rendez_vous_id is not null and not exists (
    select 1 from rendez_vous r
    where r.id = p_rendez_vous_id
      and (r.medecin_id = auth.uid()
           -- 0115 : une note déjà écrite sur un rendez-vous confié depuis à un
           -- confrère reste modifiable par son auteur.
           or exists (select 1 from rdv_transferts t
                       where t.rendez_vous_id = r.id and t.de_medecin_id = auth.uid() and t.annule_le is null))
      and r.patient_id is not distinct from p_patient_id
      and r.proche_id is not distinct from p_proche_id
      and r.patient_sans_compte_id is not distinct from p_sans_compte_id
  ) then
    raise exception 'Cette consultation ne concerne pas ce patient.';
  end if;
end;
$function$;

-- Le confrère qui a reçu une fiche peut lui redonner rendez-vous.
CREATE OR REPLACE FUNCTION public.garde_rendez_vous_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_beneficiaires int;
  v_etab_medecin uuid;
begin
  -- Contextes serveur (clé de service) : amorçage, fermeture de compte,
  -- scripts. Même convention que `garde_rendez_vous` (0080).
  if auth.uid() is null then
    return new;
  end if;

  -- 0110 : les fonctions de la salle d'attente ont déjà contrôlé le droit et
  -- la transition. Ce drapeau ne vit que le temps de leur transaction, et
  -- aucun client ne peut le poser.
  if coalesce(current_setting('docteur224.salle_attente', true), '') = '1' then
    return new;
  end if;

  /* ----- La date de création n'appartient pas au client ----- */
  new.cree_le := now();

  /* ----- Statut d'ouverture -----
   *
   * Un rendez-vous naît « en attente », ou « confirmé » quand c'est le
   * cabinet qui le prend (comptoir, téléphone) : la présence du patient
   * devant le bureau vaut confirmation.
   *
   * Les trois statuts de présence ne s'écrivent JAMAIS à la création : ils
   * constatent ce qui s'est passé, et ce constat passe par `qualifier_rdv`,
   * qui contrôle les transitions et journalise. Sans cette règle, un patient
   * fabriquait une consultation « honorée » et déposait un avis dessus.
   *
   * « Annulé » non plus : un rendez-vous annulé d'avance n'est pas un
   * rendez-vous, et il occuperait une ligne que l'index unique ne protège pas.
   */
  if new.statut not in ('en_attente', 'confirme') then
    raise exception
      'Un rendez-vous se crée « en attente » ou « confirmé » ; la présence se constate ensuite depuis l''agenda.'
      using errcode = '42501';
  end if;

  -- Le patient qui réserve en ligne ne se confirme pas lui-même : la
  -- confirmation revient au praticien ou à son secrétariat.
  if new.reserve_par_role = 'patient' and new.statut <> 'en_attente' then
    raise exception
      'Une réservation en ligne part « en attente » : la confirmation revient au praticien.'
      using errcode = '42501';
  end if;

  /* ----- Un rendez-vous se prend pour plus tard ----- */
  if (new.date + new.heure) < localtimestamp then
    raise exception 'Ce créneau est déjà passé.'
      using errcode = 'check_violation';
  end if;

  /* ----- Chez un praticien en exercice sur la plateforme ----- */
  if not exists (
    select 1 from medecins m where m.id = new.medecin_id and m.statut = 'valide'
  ) then
    raise exception 'Ce praticien n''est pas validé sur la plateforme.'
      using errcode = 'check_violation';
  end if;

  /* ----- Un seul bénéficiaire -----
   *
   * La contrainte de table n'exige qu'« au moins un ». Renseigner à la fois
   * un patient et le proche d'un autre patient passait les policies (elles
   * se lisent en OU) et faisait apparaître le rendez-vous chez ce tiers.
   */
  v_beneficiaires := (new.patient_id is not null)::int
                   + (new.proche_id is not null)::int
                   + (new.patient_sans_compte_id is not null)::int;
  if v_beneficiaires <> 1 then
    raise exception 'Un rendez-vous a exactement un bénéficiaire.'
      using errcode = 'check_violation';
  end if;

  /* ----- Une fiche sans compte appartient au cabinet qui l'a ouverte ----- */
  if new.patient_sans_compte_id is not null
     and not medecin_suit_fiche(new.medecin_id, new.patient_sans_compte_id) then
    raise exception 'Cette fiche patient n''appartient pas à ce cabinet.'
      using errcode = '42501';
  end if;

  /* ----- Le lieu d'exercice est celui du praticien, pas celui qu'on demande -----
   *
   * `etablissement_id` sert l'affichage (adresse du courriel, en-tête du
   * récapitulatif) : le client pouvait y placer l'établissement de son choix
   * et faire annoncer une consultation dans un hôpital étranger au praticien.
   *
   * On REFUSE la valeur étrangère sans la corriger d'office : la remplacer
   * par celle du praticien remplirait la colonne pour tous les rendez-vous
   * qui la laissent vide aujourd'hui (réservation en ligne, centre d'appel),
   * et changerait du même coup l'adresse annoncée dans les courriels.
   */
  if new.etablissement_id is not null then
    select m.etablissement_id into v_etab_medecin from medecins m where m.id = new.medecin_id;
    if new.etablissement_id is distinct from v_etab_medecin then
      raise exception 'Ce lieu de consultation n''est pas celui du praticien.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$function$;


CREATE OR REPLACE FUNCTION public.suivi_absence_patient_du_medecin(p_medecin uuid, p_cle text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case substr(p_cle, 1, 1)
    when 'c' then exists (
      select 1 from rendez_vous rv
      where rv.medecin_id = p_medecin and rv.patient_id = substr(p_cle, 3)::uuid)
    when 'p' then exists (
      select 1 from rendez_vous rv
      where rv.medecin_id = p_medecin and rv.proche_id = substr(p_cle, 3)::uuid)
    when 's' then medecin_suit_fiche(p_medecin, substr(p_cle, 3)::uuid)
    else false
  end;
$function$;

CREATE OR REPLACE FUNCTION public.patients_du_medecin(p_recherche text DEFAULT ''::text, p_limite integer DEFAULT 25, p_decalage integer DEFAULT 0)
 RETURNS TABLE(cle text, type_fiche text, nom text, prenom text, telephone text, date_naissance date, derniere_visite date, prochaine_visite date, nb_rdv bigint, total bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_medecin uuid;
  v_q text := trim(coalesce(p_recherche, ''));
begin
  -- L'assistant voit les patients de son médecin, comme partout ailleurs.
  select case
    when exists (select 1 from medecins m where m.id = auth.uid()) then auth.uid()
    else medecin_de_assistant()
  end into v_medecin;

  if v_medecin is null then
    return;
  end if;

  return query
  with brut as (
    select
      'c-' || p.id                          as cle,
      'compte'                              as type_fiche,
      coalesce(u.nom, '')                   as nom,
      coalesce(u.prenom, '')                as prenom,
      coalesce(u.telephone, '')             as telephone,
      p.date_naissance                      as date_naissance,
      rv.date                               as jour
    from rendez_vous rv
    join patients p on p.id = rv.patient_id
    join utilisateurs u on u.id = p.id
    where (rv.medecin_id = v_medecin
      or exists (select 1 from rdv_transferts t
                  where t.rendez_vous_id = rv.id and t.de_medecin_id = v_medecin and t.annule_le is null))

    union all

    select
      'p-' || pr.id, 'proche', pr.nom, pr.prenom, coalesce(u.telephone, ''),
      pr.date_naissance, rv.date
    from rendez_vous rv
    join proches pr on pr.id = rv.proche_id
    join utilisateurs u on u.id = pr.patient_id
    where (rv.medecin_id = v_medecin
      or exists (select 1 from rdv_transferts t
                  where t.rendez_vous_id = rv.id and t.de_medecin_id = v_medecin and t.annule_le is null))

    union all

    select
      's-' || sc.id, 'sans_compte', sc.nom, sc.prenom, coalesce(sc.telephone, ''),
      null::date, rv.date
    from patients_sans_compte sc
    left join rendez_vous rv
      on rv.patient_sans_compte_id = sc.id
     and (rv.medecin_id = v_medecin
      or exists (select 1 from rdv_transferts t
                  where t.rendez_vous_id = rv.id and t.de_medecin_id = v_medecin and t.annule_le is null))
    where sc.medecin_id = v_medecin
       or sc.id in (select x.patient_sans_compte_id from rendez_vous x where x.medecin_id = v_medecin)
       or sc.id in (select x.patient_sans_compte_id from rendez_vous x join rdv_transferts t on t.rendez_vous_id = x.id
                     where t.de_medecin_id = v_medecin and t.annule_le is null)
  ),
  groupe as (
    select
      b.cle, b.type_fiche, b.nom, b.prenom, b.telephone, b.date_naissance,
      max(b.jour) filter (where b.jour <= current_date)  as derniere_visite,
      min(b.jour) filter (where b.jour > current_date)   as prochaine_visite,
      count(b.jour)                                      as nb_rdv
    from brut b
    group by b.cle, b.type_fiche, b.nom, b.prenom, b.telephone, b.date_naissance
  ),
  filtre as (
    select g.* from groupe g
    where v_q = ''
       or g.nom ilike '%' || v_q || '%'
       or g.prenom ilike '%' || v_q || '%'
       or (g.prenom || ' ' || g.nom) ilike '%' || v_q || '%'
       or (g.nom || ' ' || g.prenom) ilike '%' || v_q || '%'
       -- Le téléphone se cherche en chiffres, quelle que soit la mise en forme.
       or (v_q ~ '[0-9]' and regexp_replace(g.telephone, '\D', '', 'g')
             like '%' || regexp_replace(v_q, '\D', '', 'g') || '%')
       -- Naissance : « 1990 », « 03/1990 » ou « 14/03/1990 » selon la saisie.
       or (g.date_naissance is not null
           and to_char(g.date_naissance, 'DD/MM/YYYY') like '%' || v_q || '%')
       or (g.date_naissance is not null and to_char(g.date_naissance, 'YYYY-MM-DD') like '%' || v_q || '%')
  )
  select
    f.cle, f.type_fiche, f.nom, f.prenom, f.telephone, f.date_naissance,
    f.derniere_visite, f.prochaine_visite, f.nb_rdv,
    (select count(*) from filtre) as total
  from filtre f
  order by f.nom, f.prenom
  limit greatest(p_limite, 1) offset greatest(p_decalage, 0);
end;
$function$;

-- Mêmes policies, même portée, avec les patients confiés et reçus en plus.
alter policy sel_proches_medecin on proches using (medecin_suit_proche(auth.uid(), id));
alter policy sel_psc on patients_sans_compte using (
  medecin_id = auth.uid()
  or (medecin_id = medecin_de_assistant() and assistant_a_permission('peut_voir_agenda'))
  or medecin_suit_fiche(auth.uid(), id)
  or (medecin_suit_fiche(medecin_de_assistant(), id) and assistant_a_permission('peut_voir_agenda'))
  or est_admin());

do $$
declare f text;
begin
  foreach f in array array[
    'a_confie_patient(uuid,uuid,uuid,uuid)', 'medecin_suit_fiche(uuid,uuid)', 'medecin_suit_proche(uuid,uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
