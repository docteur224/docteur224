/*
 * 0094 — Fermer les trous trouvés par l'audit de bout en bout du 29/11/2026.
 *
 * Trois familles de défauts, tous reproduits sur de vraies sessions avant
 * d'écrire une ligne de cette migration.
 *
 * ---------------------------------------------------------------------------
 * A · « x <> auth.uid() » ne refuse RIEN à un visiteur anonyme
 * ---------------------------------------------------------------------------
 * Quand personne n'est connecté, `auth.uid()` vaut NULL, et `x <> NULL` ne
 * vaut ni vrai ni faux : il vaut NULL. Un `if` sur NULL ne se déclenche pas,
 * donc la garde est franchie en silence. Trois fonctions `security definer`
 * étaient dans ce cas, toutes exécutables avec la seule clé publique du site :
 *
 *   qualifier_rdv        → marquer n'importe quel rendez-vous honoré/absent
 *   annuler_document     → annuler un document médical remis à un patient
 *   repondre_invitation  → accepter à la place d'un médecin son rattachement
 *                          à un établissement
 *
 * Il suffisait de connaître l'identifiant de la ligne — celui d'un rendez-vous
 * figure dans les liens des courriels. Vérifié : le journal d'audit enregistrait
 * alors « acteur_id: null », ce qu'aucun geste légitime ne produit.
 *
 * Remède en deux temps, parce qu'aucun des deux ne suffit seul :
 *   1. `is distinct from`, qui tranche même en présence d'un NULL ;
 *   2. un refus explicite quand `auth.uid()` est nul, car ces trois gestes
 *      sont des actes humains tracés — et la clé de service, elle, n'a pas
 *      besoin d'eux : elle écrit directement dans les tables.
 *   3. révocation du droit d'exécution pour `anon` : une défense de plus,
 *      à l'entrée cette fois. Contrairement aux révocations malheureuses de
 *      la 0080, aucun écran n'appelle ces fonctions sans session.
 *
 * ---------------------------------------------------------------------------
 * B · `garde_rendez_vous` ne regardait que les MODIFICATIONS
 * ---------------------------------------------------------------------------
 * Le garde posé par la 0080 est un BEFORE UPDATE. Rien ne contrôlait donc ce
 * qu'on écrivait à la CRÉATION, et les policies ne jugent que « qui », jamais
 * « quoi ». Un patient pouvait insérer un rendez-vous daté d'hier et déjà
 * « honoré », puis déposer un avis sur cette consultation qui n'a jamais eu
 * lieu : `peut_noter_rdv` ne demande qu'un rendez-vous honoré lui appartenant.
 * Vérifié de bout en bout — un avis 1 étoile a bien été publié.
 *
 * D'où un BEFORE INSERT, qui dit ce qu'un rendez-vous a le droit d'être au
 * moment où il naît. Il ne juge pas du créneau : `rdv_creneau_ouvert` (0053)
 * s'en charge déjà, et dupliquer cette règle serait la condamner à diverger
 * (voir la fonction `absence_couvre` et sa règle unique).
 *
 * ---------------------------------------------------------------------------
 * C · Quelques pas en arrière restaient possibles sur un rendez-vous tranché
 * ---------------------------------------------------------------------------
 * Un patient pouvait réactiver un rendez-vous que le praticien venait
 * d'annuler, le déplacer vers une date passée, ou l'annuler APRÈS l'heure pour
 * échapper au « non honoré ». Un praticien pouvait, lui, sortir d'un état
 * « honoré » ou « non honoré » par une écriture directe, sans la correction
 * prévue par la 0075 et donc sans aucune trace dans le journal.
 *
 * Décision du 29/11/2026 : un rendez-vous passé ne s'annule plus côté patient.
 * Le praticien et son secrétariat le peuvent encore — eux seuls savent si la
 * consultation a eu lieu, et c'est à eux qu'appartient la qualification.
 *
 * Aucune limite au nombre de créneaux qu'un patient réserve : décision prise
 * le même jour. Un plafond arbitraire gênerait un parent qui prend rendez-vous
 * pour toute sa famille.
 *
 * ---------------------------------------------------------------------------
 * Note sur les contextes serveur
 * ---------------------------------------------------------------------------
 * Toutes les règles de cette migration s'effacent quand `auth.uid()` est nul,
 * c'est-à-dire sous la clé de service : fermeture de compte qui annule les
 * rendez-vous à venir (`lib/suppression-compte.ts`), amorçage, scripts de
 * test. C'est la convention déjà retenue par `garde_rendez_vous` en 0080 ;
 * la changer ici casserait la suppression de compte.
 */

-- ===========================================================================
-- A · Les trois gardes qui laissaient passer un visiteur anonyme
-- ===========================================================================

/*
 * Reprise à l'identique de la version VIVANTE en base, à trois détails près
 * (marqués « 0094 »). Elle n'est PAS recopiée depuis la 0075 : celle-ci avait
 * été réécrite à partir d'une version périmée et avait fait disparaître les
 * rappels et les notifications des assistants — l'erreur à ne pas refaire.
 */
create or replace function public.qualifier_rdv(
  p_rdv_id uuid,
  p_statut text,
  p_correction boolean default false,
  p_motif text default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  r rendez_vous;
  v_ancien statut_rdv;
  v_beneficiaire text;
  v_motif text := nullif(trim(coalesce(p_motif, '')), '');
begin
  -- 0094 : qualifier est un acte humain, journalisé nominativement. Sans
  -- session, l'audit enregistrait « acteur_id: null » — preuve que le geste
  -- n'aurait jamais dû aboutir.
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
  --
  -- Et l'assistant(e) seulement avec « Confirmer / annuler les rendez-vous » :
  -- la garde se contentait du rattachement, si bien qu'un secrétariat en
  -- lecture seule pouvait marquer les patients présents ou absents. Les
  -- écrans demandaient déjà cette permission (0080).
  --
  -- 0094 : `is distinct from` et non `<>`.
  if r.medecin_id is distinct from auth.uid()
     and not (
       r.medecin_id is not distinct from medecin_de_assistant()
       and assistant_a_permission('peut_confirmer_annuler')
     ) then
    raise exception 'Ce rendez-vous n''est pas le vôtre.';
  end if;

  v_ancien := r.statut;

  -- Une annulation est un fait, pas une attente : elle ne se qualifie pas.
  -- Reprendre un rendez-vous annulé passe par une nouvelle réservation.
  if v_ancien = 'annule' then
    raise exception 'Un rendez-vous annulé ne se qualifie pas.';
  end if;

  -- « Honoré » et « absent » ne se posent qu'APRÈS l'heure : avant, les deux
  -- sont des suppositions. « Présent », lui, se pose à l'arrivée — le jour même.
  -- Guinée : la base tourne en UTC, qui est l'heure locale ; `localtimestamp`
  -- compare une date + une heure, sans fuseau.
  if p_statut in ('honore', 'absent') and (r.date + r.heure) > localtimestamp then
    raise exception 'Ce rendez-vous n''a pas encore eu lieu.';
  end if;

  -- Transitions contrôlées. La correction explicite (p_correction) lève la
  -- garde pour revenir sur une erreur — et elle seule. Hors correction, on ne
  -- repart pas d'un état déjà tranché ; seule la suite normale présent →
  -- honoré / absent reste ouverte.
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

  -- Le garde `rdv_garde_colonnes` (0080) refuse ces trois statuts en écriture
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

create or replace function public.annuler_document(p_document_id uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  a documents_patient;
  v_motif text := nullif(trim(coalesce(p_motif, '')), '');
  v_titulaire uuid;
begin
  -- 0094 : annuler une pièce du dossier engage son auteur, nommément.
  if auth.uid() is null then
    raise exception 'Connectez-vous pour annuler un document.'
      using errcode = '42501';
  end if;

  if v_motif is null then
    raise exception 'Un motif est obligatoire pour annuler un document.';
  end if;
  if length(v_motif) > 300 then
    raise exception 'Motif trop long (300 caractères au maximum).';
  end if;

  select * into a from documents_patient where id = p_document_id for update;
  if not found then
    raise exception 'Document introuvable.';
  end if;
  -- 0094 : `is distinct from` et non `<>`.
  if a.depose_par is distinct from auth.uid() then
    raise exception 'Seul l''auteur du document peut l''annuler.';
  end if;
  if a.annule_le is not null then
    -- Déjà annulé : ne rien refaire, et surtout pas une deuxième notification.
    return;
  end if;

  update documents_patient
     set annule_le = now(), annule_par = auth.uid(), motif_annulation = v_motif
   where id = a.id;

  v_titulaire := titulaire_du_document(a.id);
  if v_titulaire is not null then
    perform creer_notification(
      v_titulaire, 'document', 'Document annulé',
      a.titre || ' a été annulé par ' || nom_medecin(a.medecin_id)
        || ' — motif : ' || v_motif,
      '/patient/documents'
    );
  end if;

  perform ecrire_audit(
    'A annulé un document remis à un patient',
    'documents_patient', a.id,
    jsonb_build_object('cible', a.titre || ' · v' || a.version, 'motif', v_motif)
  );
end;
$function$;

create or replace function public.repondre_invitation(p_invitation_id uuid, p_accepte boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare inv invitations_etablissement%rowtype;
begin
  -- 0094 : accepter un rattachement engage le praticien lui-même.
  if auth.uid() is null then
    raise exception 'Connectez-vous pour répondre à une invitation.'
      using errcode = '42501';
  end if;

  select * into inv from invitations_etablissement where id = p_invitation_id;
  -- 0094 : `is distinct from` et non `<>`.
  if inv.id is null or inv.medecin_id is distinct from auth.uid() then
    raise exception 'Invitation introuvable ou non destinée à ce compte';
  end if;
  if inv.statut <> 'envoyee' then
    raise exception 'Invitation déjà traitée';
  end if;
  update invitations_etablissement
    set statut = case when p_accepte then 'acceptee' else 'refusee' end
    where id = p_invitation_id;
  if p_accepte then
    perform set_config('app.ecriture_reservee', 'on', true);
    update medecins set etablissement_id = inv.etablissement_id where id = inv.medecin_id;
    perform set_config('app.ecriture_reservee', 'off', true);
  end if;
end;
$function$;

-- Deuxième verrou, à l'entrée : aucun écran n'appelle ces trois fonctions
-- sans session. `authenticated` et `service_role` les gardent.
revoke execute on function public.qualifier_rdv(uuid, text, boolean, text) from anon;
revoke execute on function public.annuler_document(uuid, text) from anon;
revoke execute on function public.repondre_invitation(uuid, boolean) from anon;

-- ===========================================================================
-- B · Ce qu'un rendez-vous a le droit d'être à sa naissance
-- ===========================================================================

create or replace function public.garde_rendez_vous_insert()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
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

drop trigger if exists rdv_garde_insertion on rendez_vous;
create trigger rdv_garde_insertion
  before insert on rendez_vous
  for each row execute function garde_rendez_vous_insert();

-- ===========================================================================
-- C · Les pas en arrière, à la modification
-- ===========================================================================

/*
 * Reprise de la version VIVANTE (0080), complétée aux endroits marqués
 * « 0094 ». Tout le reste est inchangé, à la virgule près.
 */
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
  -- `qualifier_rdv` a déjà tranché qui agit et quelle transition est permise.
  v_qualification := coalesce(current_setting('docteur224.qualification_rdv', true), '') = '1';

  /* -----
   * Permissions du secrétariat.
   *
   * `upd_rdv_assistant` ouvre la table à l'assistant(e) dès qu'il/elle
   * détient L'UNE des deux permissions ; les écrans, eux, distinguent bien
   * « confirmer / annuler » de « reprogrammer ». La base doit dire la même
   * chose : sans cela, la permission de déplacer un rendez-vous valait aussi
   * celle de l'annuler.
   * ----- */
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

  /* ----- Colonnes d'identité -----
   * 0094 : `etablissement_id` et `cree_le` rejoignent la liste. Le premier
   * décide de l'adresse annoncée au patient, le second de l'ancienneté
   * affichée ; ni l'un ni l'autre n'a de raison de bouger après coup.
   */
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

  /* ----- Déplacement ----- (0094)
   *
   * On ne déplace pas un rendez-vous vers une date écoulée : l'agenda
   * n'accepterait pas la réservation, le déplacement ne doit pas servir de
   * porte dérobée. `rdv_creneau_ouvert` (0053) juge de l'ouverture du créneau,
   * pas de son ancienneté.
   */
  if (new.date, new.heure) is distinct from (old.date, old.heure)
     and (new.date + new.heure) < localtimestamp then
    raise exception 'Ce créneau est déjà passé.'
      using errcode = 'check_violation';
  end if;

  /* ----- Statut ----- */
  if new.statut is not distinct from old.statut then
    return new;
  end if;

  if v_qualification then
    return new;
  end if;

  /* ----- Un rendez-vous annulé est un fait acquis ----- (0094)
   *
   * Le patient pouvait réactiver un rendez-vous que le praticien venait
   * d'annuler — y compris quand l'annulation venait d'un congé. Reprendre
   * rendez-vous se fait en en prenant un nouveau, sur un créneau qui est
   * alors réellement contrôlé.
   */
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

  /* ----- On ne revient pas sur une présence tranchée ----- (0094)
   *
   * La règle valait pour tous SAUF les professionnels, qui pouvaient donc
   * repasser un « non honoré » en « confirmé » par une écriture directe —
   * hors du chemin de correction de la 0075, et donc sans trace. Se corriger
   * reste possible : `qualifier_rdv(..., p_correction => true)` est fait pour
   * ça, et le journal garde l'ancien et le nouveau statut.
   */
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

  /* ----- Annuler après l'heure ----- (0094, décision du 29/11/2026)
   *
   * Le patient pouvait annuler un rendez-vous déjà passé, et effacer ainsi
   * l'absence qu'on s'apprêtait à lui opposer — le suivi d'absence perdait
   * son objet. Après l'heure, seul le cabinet tranche : honoré, non honoré,
   * ou annulé s'il sait que la consultation n'avait plus lieu d'être.
   */
  if new.statut = 'annule'
     and (old.date + old.heure) < localtimestamp
     and not v_pro then
    raise exception
      'Ce rendez-vous est passé : lui-même ne s''annule plus. Signalez-le au cabinet, qui le qualifiera.'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

/*
 * Conséquence du verrou ci-dessus sur le centre d'appel : l'administrateur ne
 * peut plus annuler un rendez-vous dont la présence a été tranchée. La RPC
 * refusait déjà « honoré » ; elle le dit maintenant pour les trois, avec le
 * geste à faire, plutôt que de laisser remonter le message du garde.
 */
create or replace function public.annuler_rdv_centre_appel(p_rdv uuid, p_motif text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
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
