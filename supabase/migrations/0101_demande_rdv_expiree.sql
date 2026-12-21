-- ============================================================
-- Docteur 224 — La demande non traitée finit par expirer
--
-- Règle de gestion (21/12/2026). Une demande de rendez-vous reste
-- `en_attente` tant que le praticien ne l'a ni confirmée ni refusée. Si
-- l'heure passe sans décision, elle ne peut devenir NI « honoré » (rien
-- n'a eu lieu, le créneau n'a jamais été accordé) NI « absent » (on ne
-- manque pas un rendez-vous qu'on n'a pas obtenu — un no-show ne concerne
-- QUE les rendez-vous confirmés). Un oubli du cabinet ne pénalise personne.
--
--   confirmé  → présent → honoré / absent   (cycle de présence, 0075)
--   en attente, passé, 0–72 h → « à qualifier » (DÉDUIT, lib/statuts-rdv),
--                               le praticien peut encore trancher
--   en attente, passé, > 72 h → `expiree`     (ici) : statut terminal NEUTRE,
--                               ni honoré, ni absence, et le patient prévenu.
--
-- Pourquoi un statut distinct et non `annule`/`refusee` : ces deux-là
-- portent une INTENTION (quelqu'un a décidé). Ici personne n'a décidé.
-- `expiree` est neutre des deux côtés — il ne salit ni le taux
-- d'annulation du cabinet, ni l'historique du patient, ni le no-show.
--
-- Ce que ce fichier NE fait PAS, volontairement :
--
--   · il ne stocke PAS l'état « à qualifier » des 72 premières heures.
--     C'est un état DÉDUIT (lib/statuts-rdv.ts), robuste quand rien ne
--     tourne. Seule la clôture définitive — qui doit NOTIFIER — exige une
--     écriture, et c'est tout ce que `expirer_demandes_rdv` fait.
--
--   · il ne libère aucun créneau : une demande expirée a plus de 72 h,
--     elle est donc toujours dans le passé, et un créneau passé n'a jamais
--     bloqué une réservation (on ne réserve pas une date écoulée).
--
-- Le déclenchement ne crée PAS de nouveau planificateur : la fonction est
-- appelée par la vidange par-minute déjà en service (/api/emails/drainer),
-- comme les rappels et la synchro Google Agenda. Son retard éventuel est
-- sans conséquence — l'affichage, lui, est déduit.
-- ============================================================

-- ------------------------------------------------------------
-- 1. La valeur qui manquait
-- ------------------------------------------------------------
-- Comme 'absent' (0063) et 'present' (0075) : posée en tête et seule.
-- PostgreSQL interdit d'UTILISER une valeur d'enum dans la transaction qui
-- l'ajoute ; les fonctions ci-dessous sont en plpgsql (corps analysé à la
-- première exécution, bien après ce commit), le littéral n'y est donc lu
-- qu'au moment de l'écriture.
alter type statut_rdv add value if not exists 'expiree';

-- ------------------------------------------------------------
-- 2. La clôture : en attente + passé de plus de 72 h → expiree
-- ------------------------------------------------------------
/*
 * SECURITY DEFINER, réservée à la service_role : c'est un geste de la
 * plateforme, pas d'un utilisateur. Un patient ou un praticien ne doit pas
 * pouvoir déclencher une expiration de masse.
 *
 * Le trigger `rdv_notifie` (voir plus bas) se charge de prévenir le patient
 * à chaque bascule. On ne boucle donc pas ici pour notifier : un simple
 * UPDATE ensembliste suffit, et le trigger `for each row` fait le reste.
 *
 * `(date + heure)` est comparé à l'horloge LOCALE (localtimestamp), comme
 * partout ailleurs dans ce schéma (rappels, verrous 0094/0099) : on raisonne
 * en heure murale guinéenne, sans fuseau.
 */
create or replace function expirer_demandes_rdv()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_nb integer;
begin
  with expirees as (
    update rendez_vous
       set statut = 'expiree'
     where statut = 'en_attente'
       and (date + heure) < localtimestamp - interval '72 hours'
    returning 1
  )
  select count(*) into v_nb from expirees;
  return v_nb;
end;
$$;

revoke execute on function expirer_demandes_rdv() from public, anon, authenticated;
grant execute on function expirer_demandes_rdv() to service_role;

-- ------------------------------------------------------------
-- 3. Prévenir le patient à la bascule
-- ------------------------------------------------------------
/*
 * Une branche de plus dans `trg_notifier_rdv`, et UNE SEULE.
 *
 * Reprise INTÉGRALE de la définition vivante (0095) — la leçon de la 0095
 * elle-même : `create or replace` remplace, il ne fusionne pas ; on repart
 * donc du corps en service, jamais d'une migration antérieure, sous peine
 * d'effacer en silence rappels, notifications d'assistants et canaux.
 *
 * La branche `expiree` prévient le patient que sa demande n'a pas été
 * traitée à temps et l'invite à en reprendre une. L'UPDATE qui déclenche
 * cette bascule vient de la service_role (auth.uid() est nul) : rien à
 * conditionner à l'auteur, personne n'a « agi ». Les rappels encore en file
 * pour ce rendez-vous sont retirés — il n'aura pas lieu.
 */
create or replace function public.trg_notifier_rdv()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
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
