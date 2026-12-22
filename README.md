# Docteur 224

Plateforme de prise de rendez-vous médicaux en Guinée : site public, espaces patient, médecin, assistant(e) et établissement, console d'administration.

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Supabase (PostgreSQL, authentification, RLS). Hébergé sur Vercel : **un push sur `master` met en production**.

## Démarrer

```bash
npm install
npm run dev                              # développement
npm run build && npm run start           # version de production
node --test "scripts/tests/*.test.mjs"   # tests unitaires
npm run lint
```

`.env.local` n'est jamais commité :

| Variable | Rôle |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Accès Supabase du navigateur |
| `SUPABASE_SERVICE_ROLE_KEY` | Accès serveur, traverse la RLS. **Secret** |
| `SUPABASE_DB_PASSWORD` | Application des migrations, en local seulement |
| `NEXT_PUBLIC_SITE_URL` | Adresse du site dans les e-mails |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Images |
| `EMAIL_CLE_DRAIN` | Protège la tâche planifiée `/api/emails/drainer` |
| `ANTHROPIC_API_KEY` | Assistant IA. **Secret**, serveur seulement |
| `GOOGLE_AGENDA_CLIENT_ID`, `GOOGLE_AGENDA_CLIENT_SECRET`, `GOOGLE_AGENDA_CLE_CHIFFREMENT` | Synchronisation Google Agenda |

Migrations : `node scripts/migrer.mjs supabase/migrations/<fichier>.sql`, dans l'ordre des numéros. Le poste local et la production partagent la même base.

## Assistant IA

Mise en service, fonctionnement et essais : [docs/chatbot.md](docs/chatbot.md).
