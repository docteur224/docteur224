-- 0113 : l'anti-doublon, limité aux patients qui occupent un créneau
--
-- Un patient transféré sur une heure déjà prise, ou venu sans rendez-vous, est
-- dans la file sans réserver le créneau. L'ancien index le refusait.
--
-- Deux protections, et la première garde le même code d'erreur qu'avant
-- (23505) : les écrans de réservation et le centre d'appel disent toujours
-- « ce créneau vient d'être réservé ».
--   1. un seul rendez-vous par médecin, date et heure ;
--   2. aucun chevauchement de 30 minutes (23P01).
--
-- Tout tient dans une transaction : si la nouvelle règle ne peut pas être
-- posée, l'ancienne reste. L'ancien index ne part qu'à la fin.

begin;

create extension if not exists btree_gist with schema extensions;

create unique index if not exists uniq_rdv_creneau_occupe
  on rendez_vous (medecin_id, date, heure)
  where statut <> 'annule' and occupe_creneau;

alter table rendez_vous drop constraint if exists rdv_sans_chevauchement;
alter table rendez_vous add constraint rdv_sans_chevauchement
  exclude using gist (
    medecin_id with =,
    tsrange(date + heure, date + heure + interval '30 minutes') with &&
  ) where (statut <> 'annule' and occupe_creneau);

-- Les quatre fonctions qui disent si un créneau est libre, depuis leur version
-- en service.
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
    and rv.occupe_creneau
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
        and rv.occupe_creneau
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
          and rv.heure = c.heure and rv.statut <> 'annule' and rv.occupe_creneau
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

  -- 0113 : dans la file sans prendre de créneau. Seule la salle d'attente peut
  -- l'écrire (déclencheur `a_rdv_colonnes_salle`).
  if not new.occupe_creneau then
    return new;
  end if;

  if not creneau_ouvert_medecin(new.medecin_id, new.date, new.heure) then
    raise exception 'Ce créneau n''est pas disponible à la réservation.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$function$;

drop index if exists uniq_rdv_creneau_actif;

commit;
