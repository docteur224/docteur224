/*
 * 0096 — Deux règles que seuls les écrans portaient, et mal.
 *
 * ---------------------------------------------------------------------------
 * A · « Présent » ne se constate pas à l'avance
 * ---------------------------------------------------------------------------
 * `qualifier_rdv` refusait « honoré » et « non honoré » avant l'heure — on ne
 * déclare pas fait ce qui n'a pas eu lieu — mais laissait passer « présent »
 * sans regarder la date. L'agenda proposait donc le bouton « Patient présent »
 * sur un rendez-vous de la semaine suivante, et la base l'acceptait : le
 * patient figurait comme présent à une consultation qui n'avait pas eu lieu,
 * ce qui fausse aussi le suivi d'absence (migration 0085).
 *
 * « Présent » se pose le jour même, à l'arrivée à l'accueil. On autorise
 * toujours les jours ANTÉRIEURS : c'est le rattrapage normal d'un rendez-vous
 * passé qu'on qualifie après coup (présent, puis honoré). Seul l'avenir est
 * fermé. L'écran applique la même règle (`estMarquablePresent`), mais un
 * écran n'est pas un verrou.
 *
 * ---------------------------------------------------------------------------
 * B · Le motif d'annulation
 * ---------------------------------------------------------------------------
 * Il était obligatoire dans l'agenda du praticien et au centre d'appel, et
 * nulle part ailleurs : le tableau de bord refusait une demande d'un clic sur
 * « ✕ », et l'écran du secrétariat annulait sur un simple « Annuler ce
 * rendez-vous ? ». Une semaine plus tard, plus rien ne distinguait un patient
 * décommandé d'une erreur de saisie — alors que c'est la première question de
 * celui qui reprend le dossier, et que le suivi d'absence s'appuie dessus.
 *
 * La règle ne vise QUE les professionnels. Le patient qui annule depuis son
 * espace n'a pas de motif à fournir : le lui réclamer ajouterait un obstacle
 * là où l'on veut au contraire qu'il libère le créneau le plus tôt possible.
 *
 * Les écrans ont été repris dans le même mouvement (`DialogueAnnulationRdv`,
 * partagé par le tableau de bord et le secrétariat) : sans cela, ce verrou
 * aurait transformé deux boutons en messages d'erreur.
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

/*
 * Le motif d'annulation, ajouté à la garde des modifications (0080 puis 0094).
 * Le reste de la fonction est repris à l'identique de sa version vivante.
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

  /* ----- Annuler après l'heure ----- (0094, décision du 29/11/2026) */
  if new.statut = 'annule'
     and (old.date + old.heure) < localtimestamp
     and not v_pro then
    raise exception
      'Ce rendez-vous est passé : lui-même ne s''annule plus. Signalez-le au cabinet, qui le qualifiera.'
      using errcode = '42501';
  end if;

  /* ----- Le motif d'annulation ----- (0096)
   *
   * Exigé du cabinet, pas du patient : lui demander pourquoi il se décommande
   * le ferait hésiter à libérer le créneau, ce qui est exactement l'inverse
   * du but. Côté cabinet, c'est la trace que relira celui qui reprend le
   * dossier — et ce que le suivi d'absence (0085) interprète.
   */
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
