-- Docteur 224 — Adresse de notification des demandes conseiller
--
-- Chaque dépôt du formulaire « Échangez avec un conseiller » (/info-docteur224)
-- doit prévenir l'équipe par e-mail. Cette adresse est un réglage de
-- plateforme, pas le compte d'un administrateur précis : elle doit pouvoir
-- changer (depuis /espace-admin/conseiller) sans qu'on ait à rattacher la
-- notification à un utilisateur particulier.
--
-- Même principe que `config_messagerie` (0038) : une seule ligne, contrainte à
-- l'id 1, AUCUNE policy — ni `anon`, ni `authenticated`, ni même un admin
-- connecté ne lisent cette table depuis le navigateur. L'écran passe par
-- /api/admin/conseiller (service_role) ; l'e-mail entrant passe par la même
-- clé depuis /api/conseiller. Rejouable sans casse.

create table if not exists config_conseiller (
  id smallint primary key default 1 check (id = 1),
  email_notification text not null default 'docteur224.gn@gmail.com',
  maj_le timestamptz not null default now(),
  maj_par uuid references utilisateurs (id)
);

insert into config_conseiller (id) values (1) on conflict (id) do nothing;

alter table config_conseiller enable row level security;
-- Aucune policy : voir l'en-tête. L'accès passe par /api/admin/conseiller.
