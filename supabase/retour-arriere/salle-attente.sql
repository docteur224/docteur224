-- Retour en arrière de la salle d'attente (migrations 0110 à 0115)
--
-- Remet les fonctions, les deux policies et l'index tels qu'ils étaient EN
-- SERVICE le 30/12/2026. Les nouvelles tables et colonnes restent, inutilisées :
-- rien n'est perdu. Les trois valeurs de `statut_rdv` ne se retirent pas.
--
-- Avant de lancer : plus aucun rendez-vous ne doit porter un des nouveaux
-- statuts, et deux rendez-vous non annulés ne doivent pas partager une heure
-- chez un même médecin. Le script s'arrête de lui-même dans ces deux cas.

begin;

update salles_attente set active = false;

do $$
begin
  if exists (select 1 from rendez_vous where statut in ('appele', 'en_consultation', 'parti')) then
    raise exception 'Des rendez-vous portent encore un statut de la salle d''attente : tranchez-les d''abord.';
  end if;
end $$;

create unique index if not exists uniq_rdv_creneau_actif
  on rendez_vous (medecin_id, date, heure) where statut <> 'annule';
alter table rendez_vous drop constraint if exists rdv_sans_chevauchement;
drop index if exists uniq_rdv_creneau_occupe;

drop trigger if exists a_rdv_colonnes_salle on rendez_vous;
drop trigger if exists rdv_salle_a_jour on rendez_vous;

CREATE OR REPLACE FUNCTION public.garde_rendez_vous()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_titulaire boolean;  -- le praticien lui-même, ou l'administration
  v_assistant boolean;  -- le secrétariat de ce praticien
  v_pro boolean;
  v_qualification boolean;
begin
  -- Contextes serveur (clé de service) : fermeture de compte qui annule les
  -- rendez-vous à venir, drains, amorçage.
  if auth.uid() is null then
    return new;
  end if;

  v_titulaire := est_admin() or old.medecin_id = auth.uid();
  v_assistant := not v_titulaire
             and old.medecin_id is not distinct from medecin_de_assistant();
  v_pro := v_titulaire or v_assistant;
  v_qualification := coalesce(current_setting('docteur224.qualification_rdv', true), '') = '1';

  /* ----- Permissions du secrétariat ----- */
  if v_assistant
     and (new.date, new.heure) is distinct from (old.date, old.heure)
     and not assistant_a_permission('peut_reprogrammer') then
    raise exception
      'La permission « Reprogrammer les rendez-vous » ne vous a pas été accordée.'
      using errcode = '42501';
  end if;

  if v_assistant
     and new.statut is distinct from old.statut
     and not assistant_a_permission('peut_confirmer_annuler') then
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

  if new.statut in ('present', 'honore', 'absent') then
    raise exception
      'La présence se marque depuis l''agenda du praticien (présent, honoré, non honoré).'
      using errcode = '42501';
  end if;

  if old.statut in ('present', 'honore', 'absent') then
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
     and not exists (
       select 1 from patients_sans_compte s
       where s.id = new.patient_sans_compte_id and s.medecin_id = new.medecin_id
     ) then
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

CREATE OR REPLACE FUNCTION public.annuler_rdv_centre_appel(p_rdv uuid, p_motif text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rdv rendez_vous%rowtype;
  v_nom text;
begin
  if not est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_motif), '') = '' then
    raise exception 'Indiquez le motif de l''annulation.';
  end if;

  select * into v_rdv from rendez_vous where id = p_rdv;
  if v_rdv.id is null then
    raise exception 'Ce rendez-vous n''existe plus.';
  end if;
  if v_rdv.statut = 'annule' then
    raise exception 'Ce rendez-vous est déjà annulé.';
  end if;
  -- 0094 : les trois états de présence, et non le seul « honoré ».
  if v_rdv.statut in ('present', 'honore', 'absent') then
    raise exception
      'La présence de ce patient a déjà été constatée : la correction revient au cabinet.';
  end if;

  update rendez_vous
  set statut = 'annule', motif_annulation = btrim(p_motif)
  where id = p_rdv;

  select coalesce(
    nullif(trim(coalesce(up.prenom, '') || ' ' || coalesce(up.nom, '')), ''),
    nullif(trim(pr.prenom || ' ' || pr.nom), ''),
    nullif(trim(sc.prenom || ' ' || sc.nom), ''), 'Patient')
  into v_nom
  from rendez_vous rv
  left join utilisateurs up on up.id = rv.patient_id
  left join proches pr on pr.id = rv.proche_id
  left join patients_sans_compte sc on sc.id = rv.patient_sans_compte_id
  where rv.id = p_rdv;

  perform ecrire_audit(
    'A annulé un rendez-vous (centre d''appel)', 'rendez_vous', p_rdv,
    jsonb_build_object(
      'cible', v_nom || ' · ' || nom_medecin(v_rdv.medecin_id)
               || ' · ' || date_lisible(v_rdv.date, v_rdv.heure)
               || ' · motif : ' || btrim(p_motif)
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.trg_notifier_rdv()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_quand text := date_lisible(new.date, new.heure);
  v_medecin text := nom_medecin(new.medecin_id);
  v_lien text := '/mes-rendez-vous/' || new.id;
  -- Restauré (0059) : décide des canaux SMS / WhatsApp d'après les
  -- préférences du titulaire de l'abonnement.
  v_titulaire uuid := titulaire_abonnement_medecin(new.medecin_id);
  v_creneau_change boolean;
begin
  if tg_op = 'INSERT' then
    if new.reserve_par is distinct from new.medecin_id then
      perform creer_notification(
        new.medecin_id, 'rdv_nouveau', 'Nouveau rendez-vous',
        'Le ' || v_quand || '.', '/espace-medecin/agenda', 'rendez_vous', new.id);
    end if;
    perform creer_notification(
      new.patient_id, 'rdv_reserve', 'Rendez-vous enregistré',
      v_medecin || ' — le ' || v_quand || '.', v_lien, 'rendez_vous', new.id, v_titulaire);
    -- Celui qui a saisi le rendez-vous sait déjà qu'il existe.
    if new.reserve_par is distinct from new.medecin_id then
      perform notifier_assistants(
        new.medecin_id, 'rdv_nouveau', 'Nouveau rendez-vous',
        'Le ' || v_quand || '.', '/espace-assistant/rendez-vous', new.id);
    end if;
    perform programmer_rappels_rdv(new.id);
    return null;
  end if;

  v_creneau_change := (new.date, new.heure) is distinct from (old.date, old.heure);

  /* ----- Le déplacement, jugé pour lui-même ----- (0095)
   *
   * Et non plus dans un `elsif` que tout changement de statut simultané
   * faisait sauter. Un rendez-vous annulé n'est pas « déplacé » : l'annulation
   * ci-dessous dit déjà tout ce qu'il y a à dire.
   */
  if v_creneau_change and new.statut <> 'annule' then
    perform creer_notification(
      new.patient_id, 'rdv_reprogramme', 'Rendez-vous déplacé',
      v_medecin || ' — désormais le ' || v_quand || '.', v_lien, 'rendez_vous', new.id, v_titulaire);

    -- Le praticien l'apprend aussi : jusqu'ici, un patient pouvait déplacer
    -- son rendez-vous sans que le cabinet en soit informé autrement qu'en
    -- rouvrant l'agenda.
    if auth.uid() is distinct from new.medecin_id then
      perform creer_notification(
        new.medecin_id, 'rdv_reprogramme', 'Rendez-vous déplacé',
        'Le ' || date_lisible(old.date, old.heure) || ' → désormais le ' || v_quand || '.',
        '/espace-medecin/agenda', 'rendez_vous', new.id);
    end if;

    perform notifier_assistants(
      new.medecin_id, 'rdv_reprogramme', 'Rendez-vous déplacé',
      'Désormais le ' || v_quand || '.', '/espace-assistant/rendez-vous', new.id);

    -- Les rappels suivent le rendez-vous, sinon ils annoncent l'ancien horaire.
    perform annuler_rappels_rdv(new.id);
    perform programmer_rappels_rdv(new.id);
  end if;

  if new.statut is distinct from old.statut then
    if new.statut = 'confirme' then
      perform creer_notification(
        new.patient_id, 'rdv_confirme', 'Rendez-vous confirmé',
        v_medecin || ' — le ' || v_quand || '.', v_lien, 'rendez_vous', new.id, v_titulaire);
    elsif new.statut = 'annule' then
      if auth.uid() is distinct from new.patient_id then
        perform creer_notification(
          new.patient_id, 'rdv_annule', 'Rendez-vous annulé',
          v_medecin || ' — le ' || v_quand || '.', v_lien, 'rendez_vous', new.id, v_titulaire);
      end if;
      if auth.uid() is distinct from new.medecin_id then
        perform creer_notification(
          new.medecin_id, 'rdv_annule', 'Rendez-vous annulé',
          'Le ' || v_quand || '.', '/espace-medecin/agenda', 'rendez_vous', new.id);
      end if;
      perform notifier_assistants(
        new.medecin_id, 'rdv_annule', 'Rendez-vous annulé',
        'Le ' || v_quand || '.', '/espace-assistant/rendez-vous', new.id);
      -- Un rendez-vous annulé n'a plus de rappel à recevoir.
      perform annuler_rappels_rdv(new.id);
    elsif new.statut = 'absent' then
      -- No-show : le patient est prévenu qu'on a constaté son absence.
      -- (branche ajoutée par la 0075, conservée telle quelle)
      perform creer_notification(
        new.patient_id, 'rdv_absent', 'Absence constatée',
        'Vous ne vous êtes pas présenté(e) au rendez-vous avec ' || v_medecin
          || ' du ' || v_quand || '.', v_lien, 'rendez_vous', new.id, v_titulaire);
    elsif new.statut = 'expiree' then
      -- La demande n'a pas été traitée dans les 72 h : clôture neutre, et le
      -- patient est invité à en reprendre une. Aucune faute ne lui est
      -- imputée (ce n'est pas une absence), aucune décision n'est prêtée au
      -- cabinet (ce n'est pas une annulation).
      perform creer_notification(
        new.patient_id, 'rdv_expiree', 'Demande de rendez-vous expirée',
        'Votre demande de rendez-vous avec ' || v_medecin || ' du ' || v_quand
          || ' n''a pas été confirmée à temps. Vous pouvez en reprendre une quand vous le souhaitez.',
        v_lien, 'rendez_vous', new.id, v_titulaire);
      -- Plus de rappel pour un rendez-vous qui n'aura pas lieu.
      perform annuler_rappels_rdv(new.id);
    end if;
  end if;

  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.heures_indisponibles(p_medecin_id uuid, p_debut date, p_fin date)
 RETURNS TABLE(jour date, heure time without time zone, etat etat_creneau)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select rv.date as jour, rv.heure, 'reserve'::etat_creneau as etat
  from rendez_vous rv
  where rv.medecin_id = p_medecin_id
    and rv.date between p_debut and p_fin
    and rv.statut <> 'annule'
  union
  select ce.date as jour, ce.heure, ce.etat
  from creneaux_exceptions ce
  where ce.medecin_id = p_medecin_id
    and ce.date between p_debut and p_fin
  union
  -- Fermetures dues aux congés, limitées aux heures d'ouverture du jour :
  -- inutile d'annoncer fermé ce qui l'était déjà.
  select j.jour, g.heure, 'ferme'::etat_creneau
  from generate_series(p_debut, p_fin, interval '1 day') as s(jour)
  cross join lateral (select s.jour::date as jour) j
  cross join grille_creneaux() g
  join horaires_types ht
    on ht.medecin_id = p_medecin_id
   and ht.jour_semaine = extract(dow from j.jour)::int
   and g.heure >= ht.heure_debut and g.heure < ht.heure_fin
  where absence_couvre(p_medecin_id, j.jour, g.heure)
    and not exists (
      select 1 from creneaux_exceptions ce
      where ce.medecin_id = p_medecin_id and ce.date = j.jour and ce.heure = g.heure
    );
$function$;

CREATE OR REPLACE FUNCTION public.creneau_ouvert_medecin(p_medecin_id uuid, p_date date, p_heure time without time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    exists (select 1 from grille_creneaux() g where g.heure = p_heure)
    and not exists (
      select 1 from rendez_vous rv
      where rv.medecin_id = p_medecin_id
        and rv.date = p_date and rv.heure = p_heure
        and rv.statut <> 'annule'
    )
    and case
      when exists (
        select 1 from creneaux_exceptions ce
        where ce.medecin_id = p_medecin_id and ce.date = p_date and ce.heure = p_heure
      ) then exists (
        select 1 from creneaux_exceptions ce
        where ce.medecin_id = p_medecin_id and ce.date = p_date and ce.heure = p_heure
          and ce.etat = 'ouvert'
      )
      else exists (
        select 1 from horaires_types ht
        where ht.medecin_id = p_medecin_id
          and ht.jour_semaine = extract(dow from p_date)::int
          and p_heure >= ht.heure_debut and p_heure < ht.heure_fin
      ) and not absence_couvre(p_medecin_id, p_date, p_heure)
    end;
$function$;

CREATE OR REPLACE FUNCTION public.prochaines_dispos_medecins(p_medecin_ids uuid[], p_jours integer DEFAULT 14)
 RETURNS TABLE(medecin_id uuid, jour date, heure time without time zone, libres_ce_jour bigint, libres_total bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with bornes as (
    select current_date as debut,
           current_date + greatest(coalesce(p_jours, 14), 1) as fin
  ),
  jours as (
    select d::date as jour from bornes b, generate_series(b.debut, b.fin, interval '1 day') d
  ),
  ouverts_type as (
    select ht.medecin_id, j.jour, g.heure
    from jours j
    cross join grille_creneaux() g
    join horaires_types ht
      on ht.medecin_id = any (p_medecin_ids)
     and ht.jour_semaine = extract(dow from j.jour)::int
     and g.heure >= ht.heure_debut and g.heure < ht.heure_fin
    where not absence_couvre(ht.medecin_id, j.jour, g.heure)
  ),
  ouverts_exception as (
    select ce.medecin_id, ce.date as jour, ce.heure
    from creneaux_exceptions ce, bornes b
    where ce.medecin_id = any (p_medecin_ids)
      and ce.date between b.debut and b.fin
      and ce.etat = 'ouvert'
      and exists (select 1 from grille_creneaux() g where g.heure = ce.heure)
  ),
  candidats as (
    select * from ouverts_type union select * from ouverts_exception
  ),
  libres as (
    select c.medecin_id, c.jour, c.heure
    from candidats c
    where (c.jour + c.heure) >= (now() at time zone 'UTC')
      and not exists (
        select 1 from rendez_vous rv
        where rv.medecin_id = c.medecin_id and rv.date = c.jour
          and rv.heure = c.heure and rv.statut <> 'annule'
      )
      and not exists (
        select 1 from creneaux_exceptions ce
        where ce.medecin_id = c.medecin_id and ce.date = c.jour
          and ce.heure = c.heure and ce.etat = 'ferme'
      )
  ),
  premier as (
    select distinct on (l.medecin_id) l.medecin_id, l.jour, l.heure
    from libres l
    order by l.medecin_id, l.jour, l.heure
  )
  select
    p.medecin_id, p.jour, p.heure,
    (select count(*) from libres l where l.medecin_id = p.medecin_id and l.jour = p.jour),
    (select count(*) from libres l where l.medecin_id = p.medecin_id)
  from premier p;
$function$;

CREATE OR REPLACE FUNCTION public.bloquer_rdv_creneau_ferme()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  /*
   * Seul un rendez-vous qui ARRIVE sur un créneau, ou qui CHANGE de
   * créneau, est examiné.
   *
   * C'est ce qui permet d'annuler, de confirmer ou de marquer honoré un
   * rendez-vous déjà pris alors que le praticien a fermé la journée
   * depuis — le contraire enfermerait les deux parties : le créneau est
   * fermé, donc on ne peut plus rien y toucher, pas même annuler.
   */
  if tg_op = 'UPDATE'
     and new.medecin_id is not distinct from old.medecin_id
     and new.date is not distinct from old.date
     and new.heure is not distinct from old.heure then
    return new;
  end if;

  -- Un rendez-vous annulé ne réserve rien : il n'a pas à être contrôlé.
  if new.statut = 'annule' then
    return new;
  end if;

  if not creneau_ouvert_medecin(new.medecin_id, new.date, new.heure) then
    raise exception 'Ce créneau n''est pas disponible à la réservation.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$function$;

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
begin
  -- 0094 : qualifier est un acte humain, journalisé nominativement.
  if auth.uid() is null then
    raise exception 'Connectez-vous pour qualifier un rendez-vous.'
      using errcode = '42501';
  end if;

  if p_statut not in ('present', 'honore', 'absent') then
    raise exception 'Qualification inconnue : %', coalesce(p_statut, 'néant');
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
     ) then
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
  if p_statut in ('honore', 'absent') and (r.date + r.heure) > localtimestamp then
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
     and v_ancien in ('present', 'honore', 'absent')
     and not (v_ancien = 'present' and p_statut in ('honore', 'absent')) then
    raise exception 'Transition non autorisée (% → %). Passez par la correction.',
      v_ancien, p_statut;
  end if;

  -- Statut inchangé : rien à écrire, et surtout aucune seconde notification.
  if v_ancien = p_statut::statut_rdv then
    return;
  end if;

  -- Le garde `rdv_garde_colonnes` refuse ces trois statuts en écriture
  -- directe : ce drapeau dit que la décision vient d'être prise ici.
  perform set_config('docteur224.qualification_rdv', '1', true);
  update rendez_vous set statut = p_statut::statut_rdv where id = r.id;
  perform set_config('docteur224.qualification_rdv', '0', true);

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
    when p_proche_id is not null then exists (
      select 1 from rendez_vous rv
      where rv.medecin_id = p_medecin_id and rv.proche_id = p_proche_id
    )
    when p_sans_compte_id is not null then exists (
      select 1 from patients_sans_compte s
      where s.id = p_sans_compte_id and s.medecin_id = p_medecin_id
    )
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
      and r.medecin_id = auth.uid()
      and r.patient_id is not distinct from p_patient_id
      and r.proche_id is not distinct from p_proche_id
      and r.patient_sans_compte_id is not distinct from p_sans_compte_id
  ) then
    raise exception 'Cette consultation ne concerne pas ce patient.';
  end if;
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
    when 's' then exists (
      select 1 from patients_sans_compte sc
      where sc.medecin_id = p_medecin and sc.id = substr(p_cle, 3)::uuid)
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
    where rv.medecin_id = v_medecin

    union all

    select
      'p-' || pr.id, 'proche', pr.nom, pr.prenom, coalesce(u.telephone, ''),
      pr.date_naissance, rv.date
    from rendez_vous rv
    join proches pr on pr.id = rv.proche_id
    join utilisateurs u on u.id = pr.patient_id
    where rv.medecin_id = v_medecin

    union all

    select
      's-' || sc.id, 'sans_compte', sc.nom, sc.prenom, coalesce(sc.telephone, ''),
      null::date, rv.date
    from patients_sans_compte sc
    left join rendez_vous rv
      on rv.patient_sans_compte_id = sc.id and rv.medecin_id = v_medecin
    where sc.medecin_id = v_medecin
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

CREATE OR REPLACE FUNCTION public.assistants_utilises_du_medecin(p_medecin uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select count(*)::integer
    from assistants a
    join utilisateurs u on u.id = a.id
   where a.medecin_id = p_medecin and u.statut <> 'supprime';
$function$;

alter policy sel_proches_medecin on proches using (exists (
  select 1 from rendez_vous rv where rv.proche_id = proches.id and rv.medecin_id = auth.uid()));
alter policy sel_psc on patients_sans_compte using (
  medecin_id = auth.uid()
  or (medecin_id = medecin_de_assistant() and assistant_a_permission('peut_voir_agenda'))
  or est_admin());

commit;
