---
name: tripdex-visual-qa
description: Examiner en lecture seule le rendu TripDex après un changement significatif de mise en page, navigation, dialogue, responsive ou état visible. Utiliser ce skill après l’implémentation et la validation ciblée. Omettre les changements backend, de schéma, de tests seuls ou sans effet visuel, sauf demande explicite.
---

# QA visuelle TripDex

Inspecter l’expérience rendue et signaler les régressions visuelles ou d’interaction concrètes. La revue de code couvre la correction de l’implémentation. Ce workflow exclut le redesign, la certification de l’accessibilité et la correction des constats.

Invoquer avec `$tripdex-visual-qa baseline=<commit> head=<commit> routes=<optional> intent=<optional>`. Pour un jalon non commité, examiner le worktree en cours d’exécution par rapport à sa baseline, y compris les nouveaux fichiers touchés, et nommer la cible `worktree`. Pour un travail commité, utiliser le commit courant si head est omis. Déduire la baseline du changement transmis lorsque c’est non ambigu. Consigner la plage réellement examinée. Si les routes sont omises, les déduire des pages, composants, éléments de navigation et styles modifiés. Limiter la revue aux surfaces touchées. Lire les consignes responsive dans [AGENTS.md](../../../AGENTS.md).

## Périmètre en lecture seule

Utiliser une session de développement existante ou démarrer le serveur web local habituel avec `npm run dev:web`. Démarrer `npm run dev:api` uniquement si nécessaire et déjà configuré. Utiliser le navigateur disponible ou les outils Playwright existants pour inspecter le rendu. Examiner une spec avant de l’exécuter pour vérifier qu’elle n’écrit pas de données applicatives. Utiliser les données existantes ou déjà alimentées par un seed, et une session authentifiée existante si disponible. Ne pas alimenter ni migrer de base, créer, modifier ou supprimer de voyages, lieux, préférences ou données de compte, changer la configuration, modifier les sources, formater, appliquer un autofix, indexer, commiter ni pousser. Les captures d’écran peuvent être prises hors de l’arborescence suivie. Éviter d’y inclure des identifiants d’authentification ou des données personnelles superflues.

## Inspection

1. Vérifier l’état Git et inspecter le diff demandé avant d’ouvrir le navigateur. S’en servir pour délimiter la revue du rendu et identifier le comportement attendu. Le verdict visuel exige l’observation du rendu. Confirmer que l’application en cours d’exécution correspond à la révision demandée sans changer ni écraser le worktree.
2. Réutiliser les captures et preuves d’interaction des tests navigateur ciblés lorsqu’elles couvrent la même révision, les mêmes routes, états et viewports. Inspecter soi-même les captures de rendu et vérifier les cas manquants. Distinguer dans le rapport ce qui a été vu à l’écran, les interactions effectuées avec des sessions ou données API simulées, et les comportements backend vérifiés indépendamment. Une API mockée démontre uniquement le comportement dans le navigateur. Citer les preuves d’intégration ciblée existantes si elles sont disponibles. Éviter de relancer des E2E dans le seul but de les répéter.
3. Examiner par défaut à environ **1440 px** et **390 px**. Ajouter une largeur intermédiaire uniquement si elle est touchée. Consigner chaque viewport effectivement vérifié. Un succès sur desktop ne démontre pas un succès sur mobile.
4. Choisir les états disponibles pertinents : contenu présent, vide, chargement ou erreur si observable sans risque, sélection, libellés longs, un ou plusieurs éléments, image manquante. Inspecter la hiérarchie, la densité, l’adaptation des grilles et colonnes, les retours à la ligne, les éléments rognés, le débordement horizontal, le recadrage ou fallback des images, le focus visible et la taille pratique des cibles tactiles. Vérifier les dialogues, éléments sticky et chevauchements avec la navigation basse lorsque c’est pertinent.
5. Pour les changements de navigation, tester la destination et l’état actif, Précédent/Suivant, l’actualisation directe, l’en-tête desktop, la barre basse mobile, l’accès au compte et les variantes anonyme et authentifiée lorsqu’elles sont accessibles sans risque. Vérifier l’interaction attendue au-delà de l’URL. Par exemple, si le bouton global Add Trip `+` doit ouvrir un dialogue, l’activer et vérifier son ouverture. La cible de hash connue `/#trip-form-title` invite à un contrôle du comportement et ne constitue pas un constat de rendu.
6. Évaluer le rendu selon l’identité TripDex d’atlas contemporain et de carnet personnel de voyage : papier ou ivoire, hiérarchie à l’encre, bleu atlas pour l’exploration, terracotta pour les actions de voyage, sauge pour les visites factuelles, or par touches et couleurs distinctes pour les états système. Relever les écarts observables, notamment les panneaux, ombres ou chips excessifs, les couleurs de statut inadaptées ou les cartes trop grandes ou trop petites pour leur contenu. Utiliser des comparaisons exactes au pixel uniquement avec une référence explicite.

## Verdict et rapport

- **BLOCKER** — interface inutilisable ou parcours principal impossible à terminer.
- **MAJOR** — régression visible pour l’utilisateur ou problème responsive ou de navigation substantiel.
- **MINOR** — défaut réel de rendu ou d’interaction qui ne bloque pas le parcours.
- **POLISH** — amélioration facultative sans effet sur l’acceptation.

Utiliser **FAIL** pour tout **BLOCKER**, **MAJOR** ou **MINOR** significatif qui nécessite une correction. Utiliser **PASS WITH POLISH** uniquement lorsque les constats se limitent à des améliorations facultatives. Utiliser **PASS** lorsque le rendu pertinent a été vérifié et que rien ne fait obstacle à son acceptation. Si le navigateur ou un serveur de développement requis ne démarre pas, ou si aucun rendu de l’application n’est possible, utiliser **VISUAL QA NOT RUN** et consigner les tentatives. En cas d’inspection partielle, indiquer explicitement les scénarios non vérifiés. Utiliser **VISUAL QA NOT RUN** lorsqu’un viewport requis ou une interaction principale reste non vérifié et qu’aucune régression observée ne justifie déjà **FAIL**. Ne jamais substituer l’inspection statique ou les résultats de tests à la vérification du rendu.

Utiliser ce format de rapport :

```text
QA VISUELLE TRIPDEX

Périmètre :
...

Viewports :
...

Verdict :
PASS | PASS WITH POLISH | FAIL | VISUAL QA NOT RUN

Constats :
[severity] route — viewport
Observé :
Attendu :
Impact :
Reproduction :
Capture d’écran : <si disponible>

Non vérifié :
...
```

Si le périmètre examiné ne comporte aucun constat, indiquer « Aucune régression visuelle ou d’interaction constatée dans le périmètre examiné. » Omettre la section Non vérifié lorsque tout ce qui est pertinent a été vérifié. Pour **VISUAL QA NOT RUN**, rapporter l’échec de démarrage sans inventer de constat. Une courte checklist manuelle est facultative.

Workflow : implémentation → tests ciblés → revue de code → QA visuelle pour les changements d’interface significatifs → passe d’implémentation distincte pour les constats acceptés → nouvelle QA ciblée.
