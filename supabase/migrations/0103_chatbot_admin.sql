-- Docteur 224 — Console de l'assistant (menu admin « Chatbot »)
--
-- 1. Ajoute la permission `chatbot` au catalogue des administrateurs.
-- 2. Corrige le message d'absence : il promettait que l'assistant reste
--    disponible, alors qu'il se tait dès qu'un humain est attendu.
-- 3. Ajoute la fonction des statistiques.
--
-- À LIVRER AVEC l'écran : appliquée seule, elle ferait afficher
-- « personnalisé » au lieu de « super-admin » dans la page Équipe, dont le
-- code ne connaîtrait pas encore la nouvelle clé.
--
-- Rejouable sans casse.

-- ---------- 1 · Permission ----------
-- Copie EXACTE de PERMISSIONS dans lib/permissions-admin.ts.
create or replace function permissions_admin() returns text[]
language sql immutable set search_path = public as $$
  select array[
    'validations', 'moderation', 'utilisateurs', 'etablissements', 'pilotage',
    'finance', 'messagerie', 'parametres', 'equipe', 'audit',
    'chatbot'        -- conversations et réglages de l'assistant
  ]::text[];
$$;

-- Seuls ceux qui détenaient TOUT la reçoivent : ils restent super-admins. Les
-- autres ne gagnent rien — ces conversations peuvent parler de santé.
update utilisateurs set sous_roles_admin = permissions_admin()
 where role = 'admin' and statut <> 'supprime'
   and sous_roles_admin @> array[
     'validations', 'moderation', 'utilisateurs', 'etablissements', 'pilotage',
     'finance', 'messagerie', 'parametres', 'equipe', 'audit']::text[]
   and not sous_roles_admin @> array['chatbot']::text[];

-- ---------- 2 · Message d'absence ----------
alter table chatbot_reglages alter column message_hors_ligne set default
  'Notre équipe est actuellement absente. Votre message est bien enregistré : un conseiller vous répondra ici même dès son retour.';
-- Seulement s'il n'a pas été réécrit entre-temps.
update chatbot_reglages set message_hors_ligne =
  'Notre équipe est actuellement absente. Votre message est bien enregistré : un conseiller vous répondra ici même dès son retour.'
 where message_hors_ligne =
  'Notre équipe est actuellement absente. L’assistant reste disponible et votre message sera lu à la réouverture.';

-- ---------- 3 · Statistiques ----------
/*
 * Un mois au plus : au-delà, les conversations sont effacées et la part
 * traitée par l'IA serait calculée sur des fils manquants. Aucun texte de
 * visiteur n'est rendu. Jours en UTC, l'heure de Conakry.
 */
create or replace function chatbot_statistiques(p_jours integer) returns jsonb
language sql stable set search_path = public as $$
  with borne as (
    select current_date - (least(greatest(p_jours, 1), 30) - 1) as debut
  ), c as (
    select cree_le::date as jour, statut, escaladee_le is not null as humain
      from chatbot_conversations, borne where cree_le >= debut
  ), e as (
    select type, detail from chatbot_evenements, borne where cree_le >= debut
  )
  select jsonb_build_object(
    'conversations', (select count(*) from c),
    'humain', (select count(*) from c where humain),
    'resolues', (select count(*) from c where statut = 'resolue'),
    'reponses_ia', (select count(*) from e where type = 'reponse_ia'),
    'sans_reponse', (select count(*) from e where type = 'sans_reponse'),
    'erreurs', (select count(*) from e where type = 'erreur'),
    'par_jour', (
      select jsonb_agg(jsonb_build_object('jour', j.jour, 'ia', j.ia, 'humain', j.humain) order by j.jour)
        from (select d::date as jour,
                     count(c.jour) filter (where not c.humain) as ia,
                     count(c.jour) filter (where c.humain) as humain
                from borne, generate_series(debut::timestamp, current_date::timestamp, interval '1 day') d
                left join c on c.jour = d::date
               group by d) j),
    'outils', (
      select coalesce(jsonb_agg(jsonb_build_object('cle', o.detail, 'nb', o.nb) order by o.nb desc, o.detail), '[]')
        from (select detail, count(*) as nb from e where type = 'outil' group by detail) o),
    'motifs', (
      select coalesce(jsonb_agg(jsonb_build_object('cle', m.detail, 'nb', m.nb) order by m.nb desc, m.detail), '[]')
        from (select detail, count(*) as nb from e where type in ('escalade', 'urgence') group by detail) m)
  );
$$;
revoke execute on function chatbot_statistiques(integer) from public, anon, authenticated;
grant execute on function chatbot_statistiques(integer) to service_role;
