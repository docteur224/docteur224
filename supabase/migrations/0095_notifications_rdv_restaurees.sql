/*
 * 0095 — Rendre à `trg_notifier_rdv` ce que la 0075 lui avait pris,
 *        et prévenir le praticien quand son patient déplace un rendez-vous.
 *
 * ---------------------------------------------------------------------------
 * Ce qui s'est passé
 * ---------------------------------------------------------------------------
 * La 0075 (cycle de présence) devait ajouter UNE branche au déclencheur de
 * notifications : celle du « non honoré ». Elle a été écrite en repartant
 * d'une copie de la fonction datant de la 0036 — c'est-à-dire d'AVANT la 0057
 * (file d'e-mails et rappels) et la 0059 (couverture des assistants). Le
 * `create or replace` a donc silencieusement effacé trois mécanismes :
 *
 *   perform programmer_rappels_rdv(new.id)   → les rappels J-1 et H-5
 *   perform annuler_rappels_rdv(new.id)      → leur retrait à l'annulation
 *   perform notifier_assistants(...)         → les notifications du secrétariat
 *
 * et un quatrième, plus discret : l'argument `p_titulaire` de
 * `creer_notification`, qui décide des canaux SMS / WhatsApp d'après les
 * préférences du titulaire de l'abonnement. Sans lui, `notifications.canaux`
 * n'annonçait plus que « in_app ».
 *
 * Mesuré le 29/11/2026, avant ce correctif : plus AUCUN rappel programmé
 * depuis le 26/10 (18 rendez-vous créés entre-temps), et plus aucune
 * notification de rendez-vous pour les assistants depuis octobre.
 *
 * PostgreSQL ne signale rien dans ce cas : `create or replace function` est un
 * remplacement, pas une fusion. La leçon, déjà vraie pour les policies
 * (voir `scripts/verif-policies.mjs`), vaut donc aussi pour les fonctions :
 * **on repart de la définition VIVANTE (`pg_get_functiondef`), jamais d'une
 * migration antérieure.** Cette migration-ci a été écrite ainsi.
 *
 * ---------------------------------------------------------------------------
 * Le déplacement ne prévenait personne
 * ---------------------------------------------------------------------------
 * Défaut distinct, antérieur, et invisible aux tests : la notification de
 * déplacement vivait dans un `elsif` placé après le test du statut.
 *
 *     if new.statut is distinct from old.statut then  ...
 *     elsif new.date is distinct from old.date ...    ← jamais atteint
 *
 * Or `reprogrammerRendezVous` (lib/patient.ts) écrit la date, l'heure ET
 * `statut = 'en_attente'` d'un même geste : un rendez-vous confirmé puis
 * déplacé par son patient changeait donc de statut, entrait dans la première
 * branche — qui ne sait rien dire de « en attente » — et ressortait sans la
 * moindre notification. Ni le patient, ni le praticien, ni le secrétariat
 * n'apprenaient le déplacement, et les rappels restaient calés sur l'ancien
 * horaire.
 *
 * Les deux faits sont désormais jugés séparément : un déplacement est un
 * déplacement, quel que soit ce qu'il advient du statut au même moment.
 *
 * Le praticien est prévenu à son tour (il ne l'était pas, même quand la
 * branche fonctionnait), sauf s'il est lui-même l'auteur du déplacement —
 * même règle que pour l'annulation. Son message porte l'ancien et le nouveau
 * créneau : c'est ce qu'il doit comparer d'un coup d'œil dans son agenda.
 *
 * ---------------------------------------------------------------------------
 * Ce que cette migration ne fait PAS
 * ---------------------------------------------------------------------------
 * Elle ne reprogramme pas les rappels des rendez-vous à venir déjà créés sans
 * eux. Le mode d'envoi est « réel » : ce rattrapage expédierait de vrais
 * courriels à de vraies personnes, et cela se décide, cela ne se glisse pas
 * dans une migration. Le geste tient en une ligne, à exécuter sciemment :
 *
 *     select programmer_rappels_rdv(id) from rendez_vous
 *      where statut in ('en_attente','confirme')
 *        and (date + heure) > localtimestamp and patient_id is not null;
 *
 * Il est sans danger : `programmer_rappels_rdv` n'écrit que les échéances
 * encore à venir, `programmer_email` refuse tout envoi daté de plus d'une
 * heure dans le passé, et l'index `emails_rappel_unique` rend l'opération
 * idempotente.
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
    end if;
  end if;

  return null;
end;
$function$;
