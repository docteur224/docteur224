-- Docteur 224 — Demandes « Échangez avec un conseiller » (/info-docteur224)
--
-- Le formulaire public de la page « Docteur224 pour les soignants » recueille
-- la demande d'un PROSPECT — quelqu'un qui n'a pas encore de compte. La file
-- d'e-mails (migration 0057) ne convient pas : elle n'expédie qu'à un
-- `destinataire_id`, donc à un utilisateur existant. On dépose donc la demande
-- dans cette table, que l'équipe traitera ensuite depuis l'espace admin.
--
-- Table additive, AUCUNE policy : comme `tentatives_inscription` (0086) ou
-- `emails_en_attente` (0057), elle n'est lue et écrite que par la route
-- /api/conseiller en service_role. Le navigateur n'y touche jamais en direct,
-- donc aucune surface anonyme n'est ouverte (RLS activé, rien d'autorisé).
--
-- Rejouable sans casse.

create table if not exists demandes_conseiller (
  id uuid primary key default gen_random_uuid(),
  objet text not null,
  prenom text not null,
  nom text not null,
  email text not null,
  telephone text not null,
  specialite text,
  -- Trace d'origine, utile au frein anti-spam de la route (comptage par IP).
  -- Nullable : un en-tête de proxy absent laisse l'IP inconnue.
  ip text,
  -- Suivi côté équipe : une demande traitée ne réapparaît pas comme nouvelle.
  traite boolean not null default false,
  cree_le timestamptz not null default now()
);

-- Frein anti-spam : compte des demandes récentes d'une même adresse / IP.
create index if not exists demandes_conseiller_email
  on demandes_conseiller (email, cree_le desc);
create index if not exists demandes_conseiller_ip
  on demandes_conseiller (ip, cree_le desc);
-- Liste de l'espace admin : les plus récentes d'abord, non traitées en tête.
create index if not exists demandes_conseiller_tri
  on demandes_conseiller (traite, cree_le desc);

alter table demandes_conseiller enable row level security;
