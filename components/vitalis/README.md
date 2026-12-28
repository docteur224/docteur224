# VITALIS, l'identité de la console d'administration

Tout vit sous la classe `.vt`, posée par `app/espace-admin/layout.tsx`. Aucune règle n'atteint le site public ni les autres espaces (`scripts/tests/vitalis.test.mjs` le vérifie).

## Fichiers

| Fichier | Contenu |
|---|---|
| `vitalis.css` | Tokens clairs et sombres, thèmes personnalisés, pont des composants partagés, styles des composants |
| `base.tsx` | `Bouton`, `BoutonLien`, `BoutonIcone`, `Statut`, `Message`, `Avatar`, `Carte`, `Indicateurs`, `Indicateur`, `Progression`, `Attente` (squelette), `EtatVide`, `EtatErreur`, `Tableau`, `Ligne`, `Cellule`, `Adresse`, `LignesAttente`, `PiedPagination`, `EnTetePage` |
| `champs.tsx` | `Champ`, `MotDePasse`, `ZoneTexte`, `Liste`, `Recherche`, `Choix` (case ou radio), `Valeur`, `Interrupteur`, `Segments` (filtre), `Onglets` |
| `fenetres.tsx` | `Fenetre` (modale, large, tiroir, plein écran), `BoutonFermer`, `CroixFermer`, `Confirmation` |
| `flottants.tsx` | `Menu`, `Popover`, `Infobulles` |
| `notifications.tsx` | `notifier("…")`, `notifier("…", "erreur")` |
| `graphes.tsx` | `GrapheBarres` (classement), `GrapheLigne` (évolution), `GrapheEmpile`, chacun avec son équivalent en tableau |
| `icones.tsx` | Tracés Lucide 1.96.0, licence ISC |

L'ossature (barre latérale, en-tête, tiroir de menu) est dans `components/admin/EnTeteConsole.tsx`, et la liste des pages dans `components/admin/menu-admin.ts`.

## Tokens

- **Actions** : `--primary`, `--primary-hover`, `--primary-active`, `--on-primary`, `--accent`, `--accent-text`, `--focus`.
- **Surfaces et textes** : `--bg`, `--surface`, `--tint`, `--line`, `--control`, `--ink`, `--muted`.
- **Statuts** : `--success`, `--warning`, `--danger`, chacun avec son `-bg`. Ils ne changent jamais, quel que soit le thème.
- **Graphiques** : `--chart-1` à `--chart-4`, dans cet ordre ; `--seq-1` à `--seq-5` pour une échelle.
- **Espacements** `--space-*`, **rayons** `--radius-*`, **durées** `--vite` (150 ms), `--moyen` (180 ms), `--lent` (220 ms).

Une couleur ne s'écrit qu'à sa définition, dans `vitalis.css`. Désactivé : fond `--line`, texte `--muted`.

## Règles d'emploi

- Un seul bouton `principal` par zone. Le libellé dit le résultat : « Suspendre le compte », pas « Valider ».
- Un statut porte toujours une icône, un mot et une couleur.
- `Segments` restreint une liste ; `Onglets` change de contenu.
- Une donnée absente se dit (`valeur={null}` affiche « — » avec sa raison) ; un zéro est un vrai zéro. Les hooks de `lib/admin.ts` rendent `erreur` pour les distinguer.
- `Confirmation` nomme l'élément dans son titre et énonce la conséquence. `onConfirmer` rend un message en cas d'échec : la fenêtre reste ouverte.
- `Fenetre` : passer `modifiee` dès qu'une saisie n'est pas enregistrée, `bloquee` pendant l'envoi.

```tsx
{aSupprimer && (
  <Confirmation
    destructif titre={`Supprimer l'article « ${aSupprimer.titre} » ?`} action="Supprimer l'article"
    onConfirmer={() => supprimer(aSupprimer)} onFermer={() => setASupprimer(null)}
  >
    Il disparaît du site immédiatement. Cette action est définitive.
  </Confirmation>
)}
```

## Ajouter une page

1. Écrire `<AdminShell permission="…">` puis `<EnTetePage>`.
2. Une seule interface pour toutes les largeurs : pas de bloc `md:hidden` doublé d'un bloc `hidden md:block`.
3. Aucun emoji d'interface : une icône. Ceux des spécialités et des catégories sont des données ; `data-emoji-libre` les signale au contrôle.
4. Contrôler clair, sombre, thème personnalisé, clavier, et 360 à 1920 px.

La section 4 de `vitalis.css` donne les valeurs VITALIS aux noms du site (`--teal`, `--card`…) pour les seuls composants partagés avec les autres espaces : barre du bas du téléphone, compte suspendu, pièces jointes du chatbot, textes mis en forme. Une page de la console ne les emploie pas.
