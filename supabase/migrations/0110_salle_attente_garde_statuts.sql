-- 0110 : préparer les gardes avant les nouveaux statuts
--
-- La 0111 ajoute « appelé », « en consultation » et « parti ». Un patient peut
-- écrire sur ses propres rendez-vous : si la garde ne connaissait pas ces trois
-- états AVANT leur création, il pourrait se les attribuer. D'où l'ordre, et la
-- comparaison en texte, qui accepte des valeurs pas encore créées.
--
-- Les quatre fonctions repartent de leur version EN SERVICE au 30/12/2026
-- (pg_get_functiondef), pas d'une ancienne migration. Sans effet visible.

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

  -- 0110 : les fonctions de la salle d'attente ont déjà contrôlé le droit et
  -- la transition. Ce drapeau ne vit que le temps de leur transaction, et
  -- aucun client ne peut le poser.
  if coalesce(current_setting('docteur224.salle_attente', true), '') = '1' then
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
  -- 0094 : tous les états de présence, et non le seul « honoré ».
  if v_rdv.statut::text in ('present', 'honore', 'absent', 'appele', 'en_consultation', 'parti') then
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
  /*
   * 0110 : depuis la salle d'attente, le patient est prévenu 15 secondes plus
   * tard, le temps d'annuler (table `salle_envois`, migration 0112). Ici, on
   * tient seulement ses rappels d'accord avec le rendez-vous.
   */
  if coalesce(current_setting('docteur224.salle_attente', true), '') = '1' then
    if tg_op = 'UPDATE' then
      if (new.medecin_id, new.date, new.heure) is distinct from (old.medecin_id, old.date, old.heure)
         or new.statut is distinct from old.statut then
        perform annuler_rappels_rdv(new.id);
        if new.statut in ('en_attente', 'confirme') then
          perform programmer_rappels_rdv(new.id);
        end if;
      end if;
    end if;
    return null;
  end if;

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
