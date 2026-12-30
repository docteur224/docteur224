# VITALIS, l'identité des espaces connectés

Espaces convertis : console d'administration (28/12/2026), établissement, assistant et patient (29/12/2026). Tout vit sous la classe `.vt`, posée par `CadreVitalis` dans le `layout.tsx` de chaque espace converti. Aucune règle n'atteint le site public ni les autres espaces (`scripts/tests/vitalis.test.mjs` le vérifie).

## Fichiers

| Fichier | Contenu |
|---|---|
| `vitalis.css` | Tokens clairs et sombres, thèmes personnalisés, pont des composants partagés, styles des composants |
| `cadre.tsx` | `CadreVitalis` : police, thème et classe `.vt`, à poser dans le `layout.tsx` d'un espace. `confort` agrandit textes, champs et boutons sous 768 px : l'espace patient |
| `coquille.tsx` | `Coquille` : barre latérale, en-tête, tiroir de menu, déconnexion. Chaque espace lui décrit son menu et son compte |
| `base.tsx` | `Bouton`, `BoutonLien`, `BoutonIcone`, `Statut`, `Message`, `Avatar`, `Carte`, `Indicateurs`, `Indicateur`, `Progression`, `Attente` (squelette), `EtatVide`, `EtatErreur`, `Tableau`, `Ligne`, `Cellule`, `Adresse`, `LignesAttente`, `PiedPagination`, `EnTetePage` |
| `champs.tsx` | `Champ`, `MotDePasse`, `ZoneTexte`, `Liste`, `Recherche`, `Choix` (case ou radio), `Valeur`, `Interrupteur`, `Segments` (filtre), `Onglets` |
| `fenetres.tsx` | `Fenetre` (modale, large, tiroir, plein écran), `BoutonFermer`, `CroixFermer`, `Confirmation` |
| `flottants.tsx` | `Menu`, `Popover`, `Infobulles` |
| `notifications.tsx` | `notifier("…")`, `notifier("…", "erreur")` |
| `etapes.tsx` | Prise de rendez-vous en étapes, commune à la console et à l'assistant : `Etape`, `Recap`, `CreationFiche`, `allerA` |
| `graphes.tsx` | `GrapheBarres` (classement), `GrapheLigne` (évolution), `GrapheEmpile`, chacun avec son équivalent en tableau |
| `icones.tsx` | Tracés Lucide 1.96.0, licence ISC |

Les gardes d'accès restent dans la coquille de chaque espace (`AdminShell`, `EtablissementShell`, `AssistantShell`, `PatientShell`), et la liste des pages dans son menu (`menu-admin.ts`, `menu-etablissement.ts`, `menu-assistant.ts`, `menu-patient.ts`).

## Écrans communs aux espaces convertis

| Composant | Remplace |
|---|---|
| `components/compte/MonCompteVitalis.tsx` | l'ancien `MonCompte`, supprimé : identité, mot de passe, couleurs, abonnement, suspension, fermeture ; pour le patient, code PIN (`ReglagePin.tsx`) et export de ses données. Les textes des quatre rôles y sont |
| `components/compte/CompteSuspenduVitalis.tsx` | `CompteSuspendu` |
| `components/pro/PhotoVitalis.tsx`, `GalerieVitalis.tsx` | `PhotoProfil`, `GaleriePhotos` (médecin et établissement) |
| `components/messages/FilConversation.tsx` | `FilMessages` : le fil d'une conversation, vu du patient ou du cabinet (`cote`). `FilPatient` (assistant) en est l'enveloppe ; `integre` le pose dans une page (fiche patient) |

Les anciens restent tant qu'un espace non converti, ou l'inscription des professionnels, les emploie.

L'espace assistant a ses propres versions VITALIS, dans `components/assistant`, de composants que le médecin emploie encore sous leur ancienne forme : `Conges`, `FilPatient`, `SuiviAbsence`, `AnnulerRdv`. Les hooks de `lib/` restent communs. À la conversion du médecin, partir de ces versions plutôt que d'en écrire d'autres.

## Tokens

- **Actions** : `--primary`, `--primary-hover`, `--primary-active`, `--on-primary`, `--accent`, `--accent-text`, `--focus`.
- **Surfaces et textes** : `--bg`, `--surface`, `--tint`, `--line`, `--control`, `--ink`, `--muted`.
- **Statuts** : `--success`, `--warning`, `--danger`, chacun avec son `-bg`. Ils ne changent jamais, quel que soit le thème.
- **Graphiques** : `--chart-1` à `--chart-4`, dans cet ordre ; `--seq-1` à `--seq-5` pour une échelle ; `--serie-1` à `--serie-8` pour distinguer des personnes (un médecin par couleur dans l'agenda).
- **Espacements** `--space-*`, **rayons** `--radius-*`, **durées** `--vite` (150 ms), `--moyen` (180 ms), `--lent` (220 ms).

Une couleur ne s'écrit qu'à sa définition, dans `vitalis.css`. Désactivé : fond `--line`, texte `--muted`.

## Règles d'emploi

- Un seul bouton `principal` par zone. Le libellé dit le résultat : « Suspendre le compte », pas « Valider ».
- Un statut porte toujours une icône, un mot et une couleur.
- `Segments` restreint une liste ; `Onglets` change de contenu. `idPanneau` relie chaque onglet à son panneau : une chaîne si le panneau est unique, une fonction s'il y en a un par onglet.
- Une donnée absente se dit (`valeur={null}` affiche « — » avec sa raison) ; un zéro est un vrai zéro. Les hooks de `lib/admin.ts` et `lib/etablissement.ts` rendent `erreur` pour les distinguer.
- `Confirmation` nomme l'élément dans son titre et énonce la conséquence. `onConfirmer` rend un message en cas d'échec : la fenêtre reste ouverte.
- Un envoi se protège du double appui par une référence, pas seulement par un état : deux appuis du même instant précèdent le rendu qui bloque le bouton (`useVerrou`, `components/vitalis/verrou.ts`).
- `Fenetre` : passer `modifiee` dès qu'une saisie n'est pas enregistrée, `bloquee` pendant l'envoi.
- Une valeur à recopier (référence, numéro marchand) se place dans `.vt-copiable`, avec son bouton « Copier ».
- Un PDF composé par le serveur (`ouvrirPdf`) ou un fichier privé (`ouvrirDocument`) s'ouvre par `lib/ouvrir-pdf.ts` : l'onglet s'ouvre au clic, puis reçoit le fichier.
- Les allergies d'un patient s'affichent partout par `Allergies` (`components/medecin/fiche/BandeauAllergies.tsx`), qui distingue « non lues » de « aucune renseignée ».
- Une erreur qui empêche d'envoyer une longue fenêtre se place dans le pied, sous `.vt-pied-message` : elle reste visible sans défiler.
- Saisie faite dans la page, hors fenêtre : `GardeSaisie` (`garde.tsx`) prévient avant un lien, un rechargement ou une fermeture d'onglet. Le bouton « précédent » du navigateur n'est couvert que dans la fiche patient du médecin (`useGardeRetour`), dont les formulaires se signalent par `useSaisieEnCours`.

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

1. Écrire la coquille de l'espace (`<AdminShell permission="…">`, `<EtablissementShell>`) puis `<EnTetePage>`.
2. Une seule interface pour toutes les largeurs : pas de bloc `md:hidden` doublé d'un bloc `hidden md:block`.
3. Aucun emoji d'interface : une icône. Ceux des spécialités et des catégories sont des données ; `data-emoji-libre` les signale au contrôle.
4. Contrôler clair, sombre, thème personnalisé, clavier, et 360 à 1920 px.

La section 4 de `vitalis.css` donne les valeurs VITALIS aux noms du site (`--teal`, `--card`…) pour les seuls composants partagés avec les autres espaces : barre du bas du téléphone, compte suspendu de la console, pièces jointes du chatbot, textes mis en forme. Une page convertie ne les emploie pas.
