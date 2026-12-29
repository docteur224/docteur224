-- 0105 · Le réglage « Notifications par e-mail » de l'établissement prend effet
--
-- Il était enregistré dans `etablissements.parametres->>'notifEmail'` sans que
-- rien ne le lise. Désormais, coupé, il retient UN courriel : la réponse d'un
-- médecin à une invitation. La notification dans l'application reste créée.
--
-- Tout le reste part toujours (compte, validation, paiement, annonces) : ce
-- sont des e-mails de service, comme pour les autres rôles (0059).
--
-- Seul changement par rapport à la 0059 : le bloc marqué « 0105 ».
-- Réexécutable sans risque.

create or replace function email_autorise(p_utilisateur uuid, p_type text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_pref preferences_email%rowtype;
  v_categorie text := categorie_email(p_type);
begin
  if email_destinataire(p_utilisateur) is null then
    return false;
  end if;

  -- 0105 : choix du gestionnaire pour les réponses à ses invitations.
  if p_type = 'invitation_reponse' and exists (
    select 1 from etablissements e
     where e.gestionnaire_id = p_utilisateur
       and e.parametres->>'notifEmail' = 'false'
  ) then
    return false;
  end if;

  insert into preferences_email (utilisateur_id) values (p_utilisateur)
    on conflict (utilisateur_id) do nothing;
  select * into v_pref from preferences_email where utilisateur_id = p_utilisateur;

  return case v_categorie
    when 'rappel' then v_pref.rappels
    when 'resume' then v_pref.resumes
    -- Un e-mail de service ne se refuse pas : c'est le service lui-même.
    else true
  end;
end;
$$;

-- `create or replace` garde les droits ; on les réaffirme par prudence.
revoke execute on function email_autorise(uuid, text) from public, anon, authenticated;
