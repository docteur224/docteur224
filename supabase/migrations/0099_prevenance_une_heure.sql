-- ===========================================================================
-- 0099 · Prévenance d'une heure côté patient (annulation ET déplacement)
-- ===========================================================================
--
-- Décision du 13/12/2026. Jusqu'ici le patient pouvait annuler ou déplacer son
-- rendez-vous jusqu'à l'heure du début (la 0094 fermait seulement APRÈS
-- l'heure). On recule la frontière à UNE HEURE avant : passé ce délai, le
-- créneau est quasi perdu si le patient ne vient pas, et seul le cabinet peut
-- encore le réattribuer. Le patient est alors invité à téléphoner.
--
-- Deux gardes de `garde_rendez_vous()` changent, le reste est repris MOT POUR
-- MOT de la version vivante (0096) :
--   • déplacement : un non-pro ne déplace plus un rendez-vous qui commence dans
--     moins d'une heure (garde neuf) ;
--   • annulation  : le seuil « après l'heure » devient « à moins d'une heure »
--     (localtimestamp + interval '1 hour').
--
-- Les professionnels (praticien, secrétariat, administration) ne sont pas
-- concernés : ils gèrent les urgences de dernière minute.
--
-- À APPLIQUER À LA MAIN sur la base (comme les migrations précédentes).

create or replace function public.garde_rendez_vous()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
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
