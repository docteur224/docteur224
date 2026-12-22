# Assistant IA (chatbot)

L'assistant répond aux questions sur le site à partir d'une base d'articles, cherche des praticiens et des créneaux réels, et passe la main à l'équipe quand il le faut. Il ne pose aucun diagnostic et ne prend aucun rendez-vous lui-même : il donne le lien.

## Mise en service

1. Appliquer les migrations `0102_chatbot.sql`, `0103_chatbot_admin.sql` et `0104_chatbot_pieces.sql`.
2. Ajouter `ANTHROPIC_API_KEY` dans les variables Vercel, puis redéployer.
3. Dans **Espace admin → Chatbot** : relire les horaires, l'adresse d'alerte et les articles.
4. **Activer / Désactiver** : allumer. L'effet est visible en une minute environ.

Pour l'arrêter, éteindre ce même interrupteur : la bulle disparaît et aucun message n'est plus traité.

## Au quotidien

| Onglet | Usage |
|---|---|
| Conversations | Répondre aux visiteurs. Répondre prend la main : l'IA se tait jusqu'à « Rendre à l'IA » |
| Base de connaissances | Ce que l'IA sait du site. Une question sans réponse signale un article à écrire |
| Configuration IA | Modèle, ton, langues, accueil, plafonds de messages |
| Règles d'escalade | Mots-clés, horaires, adresse d'alerte, messages d'absence et d'urgence |
| Statistiques | Volume, part traitée par l'IA seule, questions sans réponse |
| Apparence | Textes, couleur, logo, position |

Import d'articles : CSV avec les colonnes `titre`, `contenu`, `audience` (`patient`, `pro` ou `tous`) et `categorie`, ou Markdown avec un titre `#` par article. Ils arrivent en brouillon.

L'accès demande la permission « Chatbot » (Espace admin → Équipe), y compris pour lire.

## Trajet d'un message

`POST /api/chat` répond en flux (SSE), dans cet ordre :

1. interrupteur, validation, plafonds (par visiteur, par connexion, par jour) ;
2. mots-clés d'urgence et d'escalade, **sans IA** : une urgence ne dépend d'aucun service externe ;
3. si un conseiller a la main, l'IA se tait ;
4. sinon, recherche des articles proches, puis réponse de Claude avec ses outils.

Un message peut porter une photo, un PDF ou un vocal (2 minutes au plus). Le fichier va à l'équipe : il déclenche une escalade et n'est jamais transmis à l'IA. Limites : 4 Mo par fichier, 15 fichiers par visiteur et 300 au total sur 24 heures (`lib/chatbot/pieces-serveur.ts`). Les photos sont réduites dans le navigateur, ce qui efface aussi leur position GPS.

Une escalade crée une notification pour chaque administrateur autorisé et envoie un e-mail. Aucune ne cite la conversation.

| Emplacement | Contenu |
|---|---|
| `lib/chatbot/` | Moteur, outils, consignes, escalade, validation |
| `app/api/chat/` | Routes du visiteur |
| `app/api/admin/chatbot/` | Routes de la console |
| `components/chatbot/` | Widget |
| `components/admin/chatbot/` | Console |

Les pages où la bulle s'affiche sont réglées dans `lib/chatbot/visibilite.ts`.

## Ajouter un outil

Dans `lib/chatbot/outils.ts` : décrire l'outil dans `OUTILS`, puis le traiter dans `executerOutil`. Ses données passent par `SourceDonnees`, dont la version réelle est `source-donnees.ts` ; les tests en fournissent une fausse. N'y exposer que des informations déjà publiques. Ajouter son libellé à `NOMS_OUTILS` (`components/admin/chatbot/Conversations.tsx`) et un cas dans `scripts/tests/chatbot-outils.test.mjs`.

## Données personnelles

- Les tables `chatbot_*` n'ont aucune policy RLS : seules les routes serveur y accèdent.
- Une conversation est effacée un mois après son dernier message. La purge accompagne `/api/emails/drainer`.
- Les fichiers sont dans le bucket privé `chatbot`, sans policy. Ils sont servis par `/api/chat/fichier` et `/api/admin/chatbot/fichier`, qui vérifient l'accès à chaque lecture. Quand leur message disparaît, un trigger les inscrit dans `chatbot_fichiers_a_effacer` et la purge les retire du stockage.
- Les statistiques conservées ne contiennent aucun texte de visiteur.
- Les messages sont transmis à Anthropic, comme l'indique la page « Protection des données ».

## Vérifier

```bash
node --test "scripts/tests/chatbot-*.test.mjs"

# Serveur local isolé : ni alerte réelle, ni bulle allumée en production
npm run build
CHATBOT_JOURNAL=./alertes.jsonl \
NODE_OPTIONS="--import ./scripts/chatbot-sans-alerte.mjs" npx next start -p 3107

# Dans un autre terminal ; vrais appels à Claude, environ 0,01 $
node scripts/verif-chatbot.mjs http://localhost:3107 ./alertes.jsonl
APP_URL=http://localhost:3107 node scripts/verif-chatbot-widget.mjs
```

La syntaxe `VARIABLE=valeur commande` est celle de Git Bash. **Sans le préchargement de `chatbot-sans-alerte.mjs`, une escalade d'essai alerte réellement l'équipe.**
