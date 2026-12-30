-- 0111 : les trois états qui manquaient au jour J
--
-- `appele`, `en_consultation` et `parti`. Le reste existait déjà : attendu
-- (`confirme`), présent, honoré, non honoré (`absent`), annulé.
--
-- Seule dans son fichier : PostgreSQL interdit d'employer une valeur
-- d'énumération dans la transaction qui l'ajoute. À appliquer APRÈS la 0110,
-- dont la garde empêche un patient de s'écrire « appelé » lui-même, et après
-- la mise en ligne du code qui sait afficher ces trois états.
--
-- Une valeur d'énumération ne se retire pas. Inutilisée, elle est sans effet.

alter type statut_rdv add value if not exists 'appele';
alter type statut_rdv add value if not exists 'en_consultation';
alter type statut_rdv add value if not exists 'parti';
