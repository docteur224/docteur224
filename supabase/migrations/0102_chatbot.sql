-- Docteur 224 — Assistant conversationnel (chatbot)
--
-- Socle de données de l'assistant : fils de conversation, base de
-- connaissances, réglages, règles d'escalade, frein anti-abus et compteurs.
--
-- QUATRE DÉCISIONS À CONNAÎTRE AVANT DE TOUCHER À CE FICHIER
--
-- 1. AUCUNE POLICY, sur aucune table. RLS activée, rien d'autorisé : comme
--    `demandes_conseiller` (0097), tout passe par des routes serveur en
--    service_role. Un visiteur écrit ici des choses de santé ; ni `anon`, ni
--    un compte connecté, ni même un administrateur ne lisent ces tables
--    depuis le navigateur.
-- 2. PRÉFIXE `chatbot_` partout : `messages` existe déjà (messagerie
--    patient-médecin) et n'a rien à voir.
-- 3. CONSERVATION D'UN MOIS. Un fil est supprimé un mois après son dernier
--    message (`chatbot_purger`). Les statistiques survivent parce qu'elles
--    vivent à part, dans `chatbot_evenements`, qui ne porte NI texte de
--    visiteur NI lien vers un fil.
-- 4. LIVRÉ ÉTEINT (`actif = false`). Appliquer cette migration ne change
--    rien au site tant qu'un administrateur n'a pas activé l'assistant.
--
-- Entièrement additive et rejouable sans casse.

-- ---------- 1 · Réglages (une seule ligne) ----------
create table if not exists chatbot_reglages (
  id smallint primary key default 1 check (id = 1),
  actif boolean not null default false,
  modele text not null default 'claude-haiku-5-5',
  -- Remplace la « température », que les modèles Claude actuels refusent.
  effort text not null default 'medium' check (effort in ('low', 'medium', 'high')),
  -- Personnalité et ton. Les règles de sécurité (aucun diagnostic, données
  -- réelles seulement…) ne sont PAS ici : elles vivent dans le code et sont
  -- toujours ajoutées, pour qu'une consigne réécrite ne puisse les effacer.
  consignes text not null default '',
  langues text[] not null default '{fr}',
  message_accueil text not null default 'Bonjour 👋 Je suis l’assistant de Docteur 224. Comment puis-je vous aider ?',
  -- Texte affiché sous le titre quand l'équipe est ouverte (« Réponse immédiate »).
  temps_attente text not null default 'Réponse immédiate',
  message_hors_ligne text not null default 'Notre équipe est actuellement absente. L’assistant reste disponible et votre message sera lu à la réouverture.',
  message_urgence text not null default 'Si la vie est en danger, n’attendez pas de réponse ici : rendez-vous immédiatement au service des urgences de l’hôpital ou de la clinique le plus proche, ou faites-vous y conduire.',
  message_escalade text not null default 'Je transmets votre demande à notre équipe. Un conseiller vous répondra ici même.',
  -- Clé « 0 » (dimanche) à « 6 » → {"debut":"08:00","fin":"18:00"}. Jour absent = fermé.
  horaires jsonb not null default '{"1":{"debut":"08:00","fin":"18:00"},"2":{"debut":"08:00","fin":"18:00"},"3":{"debut":"08:00","fin":"18:00"},"4":{"debut":"08:00","fin":"18:00"},"5":{"debut":"08:00","fin":"18:00"}}',
  -- Vide : on reprend l'adresse des demandes conseiller (0098).
  email_escalade text,
  -- Couleurs, logo, titres et position du widget. Vide = charte du site.
  apparence jsonb not null default '{}',
  max_messages_visiteur_heure integer not null default 30 check (max_messages_visiteur_heure between 1 and 500),
  max_messages_ip_heure integer not null default 120 check (max_messages_ip_heure between 1 and 5000),
  -- Garde-fou de facturation : au-delà, l'IA se tait jusqu'au lendemain.
  max_messages_jour integer not null default 2000 check (max_messages_jour between 1 and 100000),
  maj_le timestamptz not null default now(),
  maj_par uuid references utilisateurs (id) on delete set null
);
insert into chatbot_reglages (id) values (1) on conflict (id) do nothing;

-- ---------- 2 · Conversations ----------
create table if not exists chatbot_conversations (
  id uuid primary key default gen_random_uuid(),
  -- Empreinte SHA-256 du jeton posé en cookie : la base ne détient jamais le
  -- jeton lui-même, une fuite de la table n'ouvre donc aucune conversation.
  visiteur_hash text not null,
  -- Rattachement au compte. `cascade` : fermer son compte efface ses fils.
  utilisateur_id uuid references utilisateurs (id) on delete cascade,
  statut text not null default 'ia'
    check (statut in ('ia', 'attente_humain', 'humain', 'resolue')),
  motif_escalade text,
  escaladee_le timestamptz,
  pris_par uuid references utilisateurs (id) on delete set null,
  resolue_le timestamptz,
  page_origine text,
  non_lus_admin integer not null default 0,
  cree_le timestamptz not null default now(),
  dernier_message_le timestamptz not null default now()
);
create index if not exists chatbot_conversations_visiteur
  on chatbot_conversations (visiteur_hash, dernier_message_le desc);
create index if not exists chatbot_conversations_utilisateur
  on chatbot_conversations (utilisateur_id) where utilisateur_id is not null;
create index if not exists chatbot_conversations_file
  on chatbot_conversations (statut, dernier_message_le desc);
create index if not exists chatbot_conversations_purge
  on chatbot_conversations (dernier_message_le);

-- ---------- 3 · Messages ----------
create table if not exists chatbot_messages (
  id uuid primary key default gen_random_uuid(),
  -- Ordre sûr : deux messages d'une même transaction ont le même `cree_le`.
  rang bigint generated always as identity,
  conversation_id uuid not null references chatbot_conversations (id) on delete cascade,
  role text not null check (role in ('visiteur', 'ia', 'humain', 'systeme')),
  type text not null default 'texte'
    check (type in ('texte', 'urgence', 'escalade', 'erreur')),
  contenu text not null check (char_length(contenu) <= 20000),
  -- Outils appelés pour cette réponse : [{nom, entree, nb_resultats}].
  outils jsonb,
  auteur_id uuid references utilisateurs (id) on delete set null,
  -- La base d'aide n'a pas su répondre : alimente « questions sans réponse ».
  sans_reponse boolean not null default false,
  cree_le timestamptz not null default now()
);
create index if not exists chatbot_messages_fil on chatbot_messages (conversation_id, rang);
create index if not exists chatbot_messages_sans_reponse
  on chatbot_messages (cree_le desc) where sans_reponse;

-- Tient la file à jour quel que soit l'auteur de l'écriture.
create or replace function chatbot_message_ajoute() returns trigger
language plpgsql set search_path = public as $$
begin
  update chatbot_conversations
     set dernier_message_le = greatest(dernier_message_le, new.cree_le),
         non_lus_admin = case
           when new.role = 'visiteur' then non_lus_admin + 1
           when new.role = 'humain' then 0
           else non_lus_admin
         end
   where id = new.conversation_id;
  return new;
end;
$$;
drop trigger if exists chatbot_messages_ajout on chatbot_messages;
create trigger chatbot_messages_ajout after insert on chatbot_messages
  for each row execute function chatbot_message_ajoute();

-- ---------- 4 · Base de connaissances ----------
create table if not exists chatbot_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  titre text not null check (char_length(titre) between 1 and 200),
  -- Les deux rubriques du widget ; « tous » apparaît dans les deux.
  audience text not null default 'tous' check (audience in ('patient', 'pro', 'tous')),
  categorie text not null default 'Général',
  contenu text not null check (char_length(contenu) between 1 and 20000),
  publie boolean not null default false,
  position integer not null default 0,
  -- Recherche plein texte française, insensible aux accents. Le titre pèse
  -- plus que le corps. `normaliser_recherche` vient de la 0068.
  recherche tsvector generated always as (
    setweight(to_tsvector('french'::regconfig, normaliser_recherche(titre)), 'A') ||
    setweight(to_tsvector('french'::regconfig, normaliser_recherche(contenu)), 'B')
  ) stored,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  maj_par uuid references utilisateurs (id) on delete set null
);
create index if not exists chatbot_articles_recherche on chatbot_articles using gin (recherche);
create index if not exists chatbot_articles_liste on chatbot_articles (publie, audience, position);

/*
 * Articles publiés les plus proches d'une question.
 *
 * Les mots sont reliés par OU, jamais par ET : une question posée en langage
 * naturel contient toujours des mots absents de l'article, et un ET ne
 * rendrait presque jamais rien. C'est le classement qui fait le tri.
 */
create or replace function chatbot_rechercher_articles(p_question text, p_limite integer default 4)
returns table (id uuid, slug text, titre text, categorie text, audience text, contenu text, pertinence real)
language sql stable set search_path = public as $$
  with q as (
    select string_agg(quote_literal(lexeme), ' | ')::tsquery as requete
      from unnest(to_tsvector('french'::regconfig, normaliser_recherche(left(p_question, 1000))))
  )
  select a.id, a.slug, a.titre, a.categorie, a.audience, a.contenu,
         ts_rank(a.recherche, q.requete) as pertinence
    from chatbot_articles a, q
   where a.publie and q.requete is not null and a.recherche @@ q.requete
   order by pertinence desc, a.position, a.id
   limit least(greatest(p_limite, 1), 20);
$$;

-- ---------- 5 · Règles d'escalade ----------
create table if not exists chatbot_regles_escalade (
  id uuid primary key default gen_random_uuid(),
  cle text not null unique,
  libelle text not null,
  -- « urgence » affiche le message d'urgence ; « escalade » passe à un humain.
  type text not null default 'escalade' check (type in ('urgence', 'escalade')),
  mots_cles text[] not null default '{}',
  actif boolean not null default true,
  position integer not null default 0,
  maj_le timestamptz not null default now()
);

insert into chatbot_regles_escalade (cle, libelle, type, position, mots_cles) values
  ('urgence', 'Urgence médicale', 'urgence', 0, array[
    'urgence vitale', 'en train de mourir', 'va mourir', 'douleur thoracique',
    'douleur à la poitrine', 'mal à la poitrine', 'crise cardiaque', 'infarctus', 'avc',
    'n''arrive plus à respirer', 'ne respire plus', 'du mal à respirer', 'étouffe',
    'perte de connaissance', 'perdu connaissance', 'évanoui', 'évanouie', 'inconscient', 'inconsciente',
    'hémorragie', 'saigne beaucoup', 'saignement important', 'convulsion', 'convulsions',
    'empoisonnement', 'overdose', 'suicide', 'suicider', 'me tuer', 'envie de mourir']),
  ('humain', 'Demande d’un humain', 'escalade', 1, array[
    'parler à un humain', 'parler à quelqu''un', 'parler à une personne', 'parler à un conseiller',
    'un conseiller', 'un vrai humain', 'une vraie personne', 'service client']),
  ('facturation', 'Facturation et remboursement', 'escalade', 2, array[
    'remboursement', 'rembourser', 'remboursez', 'facture', 'facturation',
    'débité deux fois', 'payé deux fois', 'paiement échoué']),
  ('reclamation', 'Réclamation', 'escalade', 3, array[
    'réclamation', 'porter plainte', 'plainte', 'arnaque', 'avocat', 'scandaleux', 'inadmissible']),
  ('donnees_personnelles', 'Données personnelles', 'escalade', 4, array[
    'données personnelles', 'supprimer mes données', 'effacer mes données', 'fuite de données',
    'compte piraté', 'piratage', 'rgpd'])
on conflict (cle) do nothing;

-- ---------- 6 · Frein anti-abus ----------
create table if not exists chatbot_debit (
  id bigint generated always as identity primary key,
  visiteur_hash text not null,
  ip_hash text, -- empreinte, jamais l'adresse en clair ; nulle si inconnue
  cree_le timestamptz not null default now()
);
create index if not exists chatbot_debit_visiteur on chatbot_debit (visiteur_hash, cree_le desc);
create index if not exists chatbot_debit_ip on chatbot_debit (ip_hash, cree_le desc);
create index if not exists chatbot_debit_date on chatbot_debit (cree_le);

/*
 * Réserve un message, et dit quel plafond l'arrête : 'ok', 'visiteur', 'ip'
 * ou 'jour'. Les plafonds sont lus dans les réglages.
 *
 * Le verrou consultatif met les appels en file : sans lui, une rafale de
 * requêtes simultanées compterait toutes le même total et passerait. Un
 * message refusé n'est pas compté au plafond du jour — sinon un seul abuseur
 * suffirait à éteindre l'assistant pour tout le monde.
 */
create or replace function chatbot_reserver_message(p_visiteur_hash text, p_ip_hash text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  r chatbot_reglages%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('chatbot_debit'));
  select * into r from chatbot_reglages where id = 1;

  if (select count(*) from chatbot_debit
       where visiteur_hash = p_visiteur_hash and cree_le > now() - interval '1 hour')
     >= r.max_messages_visiteur_heure then
    return 'visiteur';
  end if;
  if p_ip_hash is not null
     and (select count(*) from chatbot_debit
           where ip_hash = p_ip_hash and cree_le > now() - interval '1 hour')
     >= r.max_messages_ip_heure then
    return 'ip';
  end if;
  if (select count(*) from chatbot_debit where cree_le >= date_trunc('day', now()))
     >= r.max_messages_jour then
    return 'jour';
  end if;

  insert into chatbot_debit (visiteur_hash, ip_hash) values (p_visiteur_hash, p_ip_hash);
  return 'ok';
end;
$$;

-- ---------- 7 · Compteurs anonymes ----------
-- Ni texte, ni fil, ni visiteur : ces lignes survivent à la purge.
create table if not exists chatbot_evenements (
  id bigint generated always as identity primary key,
  type text not null check (type in
    ('conversation', 'reponse_ia', 'outil', 'escalade', 'urgence', 'sans_reponse', 'resolution', 'erreur')),
  -- Nom de l'outil ou clé de la règle ; jamais ce qu'a écrit le visiteur.
  detail text check (char_length(detail) <= 60),
  jetons_entree integer,
  jetons_sortie integer,
  cree_le timestamptz not null default now()
);
create index if not exists chatbot_evenements_type on chatbot_evenements (type, cree_le desc);

-- ---------- 8 · Purge ----------
create or replace function chatbot_purger() returns integer
language plpgsql security definer set search_path = public as $$
declare v_nb integer;
begin
  delete from chatbot_debit where cree_le < now() - interval '2 days';
  delete from chatbot_conversations where dernier_message_le < now() - interval '1 month';
  get diagnostics v_nb = row_count;
  return v_nb;
end;
$$;

-- ---------- 9 · Accès ----------
alter table chatbot_reglages enable row level security;
alter table chatbot_conversations enable row level security;
alter table chatbot_messages enable row level security;
alter table chatbot_articles enable row level security;
alter table chatbot_regles_escalade enable row level security;
alter table chatbot_debit enable row level security;
alter table chatbot_evenements enable row level security;

revoke execute on function chatbot_rechercher_articles(text, integer) from public, anon, authenticated;
revoke execute on function chatbot_reserver_message(text, text) from public, anon, authenticated;
revoke execute on function chatbot_purger() from public, anon, authenticated;
revoke execute on function chatbot_message_ajoute() from public, anon, authenticated;
grant execute on function chatbot_rechercher_articles(text, integer) to service_role;
grant execute on function chatbot_reserver_message(text, text) to service_role;
grant execute on function chatbot_purger() to service_role;

-- ---------- 10 · Articles de départ ----------
-- Repris de lib/faq-data.ts, recalés sur le comportement actuel (délai d'une
-- heure de la 0099). L'article sur les données de santé reste en BROUILLON :
-- sa formulation engage la plateforme, à l'équipe de la valider.
insert into chatbot_articles (slug, titre, audience, categorie, position, publie, contenu) values
  ('reservation-gratuite', 'La réservation est-elle payante ?', 'patient', 'Prendre rendez-vous', 10, true,
   'Non. Prendre rendez-vous sur Docteur 224 est gratuit pour les patients. La consultation, elle, se règle sur place, directement auprès du praticien.'),
  ('rendez-vous-bien-pris', 'Comment savoir si mon rendez-vous est bien pris ?', 'patient', 'Prendre rendez-vous', 20, true,
   'Il apparaît immédiatement dans « Mes rendez-vous ». Le praticien ou son secrétariat le confirme ensuite : vous en êtes prévenu dans l’application, et par e-mail si vous avez renseigné une adresse.'),
  ('creneaux-a-jour', 'Les créneaux affichés sont-ils à jour ?', 'patient', 'Prendre rendez-vous', 30, true,
   'Oui : ce sont les disponibilités que le praticien tient lui-même à jour, moins les créneaux déjà réservés.'),
  ('rendez-vous-pour-un-proche', 'Puis-je prendre rendez-vous pour quelqu’un d’autre ?', 'patient', 'Prendre rendez-vous', 40, true,
   'Oui. Ajoutez la personne dans « Mes proches » (enfant, conjoint, parent…), puis choisissez-la au moment de réserver. Vos proches n’ont pas besoin de compte.'),
  ('deplacer-annuler', 'Puis-je déplacer ou annuler un rendez-vous ?', 'patient', 'Modifier ou annuler', 50, true,
   'Oui, depuis « Mes rendez-vous », jusqu’à une heure avant le rendez-vous. « Modifier » le déplace sur une autre disponibilité du même praticien, « Annuler » le libère. À moins d’une heure du rendez-vous, téléphonez directement au cabinet.'),
  ('absence-au-rendez-vous', 'Que se passe-t-il si je ne me présente pas ?', 'patient', 'Modifier ou annuler', 60, true,
   'Le praticien note le rendez-vous comme non honoré. Si vous ne pouvez pas venir, annulez en ligne jusqu’à une heure avant, ou appelez le cabinet : quelqu’un d’autre pourra prendre la place.'),
  ('annulation-par-le-praticien', 'Le praticien peut-il annuler de son côté ?', 'patient', 'Modifier ou annuler', 70, true,
   'Oui, en cas d’urgence ou d’imprévu. Vous en êtes averti et pouvez immédiatement choisir un autre créneau.'),
  ('qui-peut-laisser-un-avis', 'Qui peut laisser un avis ?', 'tous', 'Avis et confiance', 80, true,
   'Uniquement un patient dont la consultation a réellement eu lieu, et une seule fois par consultation.'),
  ('retirer-un-avis', 'Un praticien peut-il faire retirer un avis ?', 'tous', 'Avis et confiance', 90, true,
   'Non. Il dispose d’un droit de réponse publique. Un avis ne peut être retiré que par son auteur, ou par notre équipe s’il est signalé et contraire aux règles (propos injurieux, contenu hors sujet, données personnelles).'),
  ('profils-verifies', 'Les profils des médecins sont-ils vérifiés ?', 'tous', 'Avis et confiance', 100, true,
   'Oui. Les comptes professionnels sont contrôlés par notre équipe avant la mise en ligne de la fiche : un praticien n’apparaît dans les résultats qu’une fois son dossier validé.'),
  ('ecrire-a-un-medecin', 'Puis-je écrire à un médecin sans avoir de rendez-vous ?', 'patient', 'Messages et contact', 110, true,
   'Oui. Depuis la messagerie de votre espace patient, vous pouvez contacter n’importe quel médecin validé de l’annuaire. Pour une urgence, rendez-vous au service des urgences le plus proche.'),
  ('inscription-medecin', 'Je suis médecin : comment m’inscrire ?', 'pro', 'Professionnels de santé', 120, true,
   'Créez un compte professionnel, renseignez votre spécialité et vos justificatifs. Notre équipe vérifie le dossier avant la mise en ligne de votre fiche ; vous êtes prévenu dès la validation.'),
  ('confier-agenda-secretariat', 'Puis-je confier mon agenda à mon secrétariat ?', 'pro', 'Professionnels de santé', 130, true,
   'Oui. Depuis « Mes assistant(e)s », vous invitez une personne et choisissez ce qu’elle peut faire : voir l’agenda, confirmer, reprogrammer, créer un rendez-vous, gérer les créneaux. Aucune permission ne donne accès aux données financières.'),
  ('rattacher-etablissement', 'Puis-je rattacher mon cabinet à un établissement ?', 'pro', 'Professionnels de santé', 140, true,
   'Un établissement peut vous inviter à le rejoindre ; vous recevez l’invitation dans votre espace et restez libre de l’accepter ou de la refuser.'),
  ('mot-de-passe-oublie', 'J’ai oublié mon mot de passe : comment le réinitialiser ?', 'tous', 'Compte et données', 150, true,
   'Depuis l’écran de connexion, utilisez « Mot de passe oublié ». Un e-mail contenant un lien de réinitialisation vous est envoyé ; ce lien est valable un temps limité et à usage unique.'),
  ('donnees-de-sante', 'Mes données de santé sont-elles protégées ?', 'tous', 'Compte et données', 160, false,
   'BROUILLON À VALIDER — Chaque compte n’accède qu’à ses propres données. Le praticien que vous consultez peut tenir un dossier de suivi (notes, documents, constantes). Le détail figure sur la page « Protection des données ».')
on conflict (slug) do nothing;
