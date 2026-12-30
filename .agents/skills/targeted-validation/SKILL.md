---
name: targeted-validation
description: Sélectionner et exécuter le plus petit ensemble de tests TripDex qui prouve un changement de comportement. Utiliser ce skill pour les implémentations, corrections ou refactorings qui exigent une validation. L’omettre lorsque la demande exige explicitement une suite complète ou une validation de release.
---

# Validation ciblée

Préparer la couverture pendant l’implémentation, puis valider le lot intégré dans la campagne finale d’[AGENTS.md](../../../AGENTS.md). En cours de développement, ne lancer qu’un contrôle rapide utile pour poursuivre. Choisir la couche de test la moins coûteuse qui prouve chaque comportement, sans sacrifier les frontières distinctes qu’il faut vérifier.

## Réutiliser la CI

- Commencer par le verdict et les résumés des jobs de la PR. Vérifier la tentative, les SHA de base, de tête et testé, les contrôles exécutés et les limites (mocks, services réels, environnement). Consulter uniquement le job, l’étape ou l’artefact utile ; ne pas télécharger les logs complets par défaut.
- Pour un delta local ou une ancienne révision, comparer les entrées du contrôle : code et dépendances, contrat, configuration, tests, fixtures et environnement. Si leur équivalence est démontrée, consigner le résultat réutilisé et le rejeu local réellement évité. Sinon, compléter le contrôle affecté ou attendre le run du bon SHA. Ne jamais présenter la réutilisation comme un PASS CI du nouveau SHA.
- La sélection locale ne réduit pas le socle obligatoire de la PR. Un contrôle requis absent, non terminé ou non réussi est une preuve manquante ou un échec, pas une exclusion acceptable. Voir le [guide CI](../../../docs/ci.md).

## Procédure

1. Partir du diff d’implémentation et des éléments transmis. Identifier les consommateurs qui partagent la règle modifiée et la défaillance observable que chaque test retenu détecterait. Par exemple, tester l’admission à un concours et sa liste d’éligibilité lorsque la même règle de publication régit les deux.
2. Trouver la couverture existante la plus proche et examiner son runner et sa configuration avant de composer une commande.
3. Choisir la couche pertinente la plus limitée :
   - Calcul pur, mapper, pipe, service ou helper — test unitaire ciblé.
   - Repository ou comportement réel PostgreSQL/Prisma — test d’intégration de base de données ciblé.
   - Contrôleur, DTO de requête, guard ou contrat de réponse HTTP — test E2E API ciblé.
   - Helper de présentation Vue, composable ou mapping UI — test unitaire web ciblé.
   - Interaction qui nécessite un navigateur réel pour être prouvée utilement — test Playwright ciblé.
4. Ajouter une deuxième couche uniquement si le changement franchit cette frontière. Par exemple, une règle métier de service combinée à un contrat HTTP exige le test unitaire du service et le test HTTP pertinents. Playwright n’est pas automatiquement nécessaire.
5. Pour un comportement non couvert, ajouter le plus petit test de régression déterministe à sa frontière observable. Privilégier Arrange / Act / Assert et éviter les tests de l’implémentation privée ou le recours excessif aux mocks.

## Autorisation et effets de bord

Appliquer ces contrôles uniquement aux comportements affectés. Tester un acteur autorisé et un acteur refusé au point où la règle est appliquée. Un guard mocké peut fournir une identité. Il ne prouve ni la vérification des identifiants ni la décision d’autorisation qu’il remplace.

Pour une mutation refusée, examiner les effets persistants pertinents, par exemple la place au concours reste libre et le vote précédent reste intact. Pour les blocages, tester les deux sens. Si les permissions peuvent changer de manière concurrente, tester l’ordre avec des transactions indépendantes lorsqu’un test séquentiel manquerait la race condition.

## Cibles de test TripDex

- Les tests unitaires API utilisent Jest pour `apps/api/src/**/*.spec.ts`. Depuis la racine du dépôt, cibler un fichier avec `npm run test --workspace=api -- --runInBand src/<area>/<target>.spec.ts`.
- Les tests API HTTP/E2E utilisent Jest avec `apps/api/test/jest-e2e.json` et les fichiers `*.e2e-spec.ts`. Cibler un fichier avec `npm run test:e2e --workspace=api -- test/<target>.e2e-spec.ts`.
- Les tests d’intégration API avec la base utilisent le runner Node. Examiner les scripts API `test:db:*` et les fichiers d’intégration disponibles avant de choisir la plus petite cible pertinente. `test:db:users`, `test:db:community` et `test:storage` sont des exemples actuels. Les autres fichiers d’intégration DB ont besoin du build API ciblé utilisé par ces scripts. Examiner le test avant de l’exécuter directement.
- Les tests unitaires web utilisent le runner Node sur `apps/web/test/unit/*.test.mjs`. Pour cibler un fichier, exécuter `node --test test/unit/<target>.test.mjs` depuis `apps/web`.
- Les tests web en navigateur utilisent Playwright. Cibler une spec de navigateur de la configuration par défaut avec `npm run test:e2e --workspace=web -- test/<target>.spec.ts`. Utiliser `test:passport` ou `test:community` uniquement lorsque la configuration correspondante est pertinente.

Ne pas exécuter tous les tests d’une catégorie uniquement parce que plusieurs fichiers modifiés contribuent à un comportement. Valider ce comportement avec le plus petit ensemble cohérent.

## Gestion des échecs

1. Déterminer si le changement courant cause l’échec.
2. Examiner l’implémentation et le test pertinents.
3. Corriger uniquement le problème pertinent lorsque c’est justifié.
4. Relancer la plus petite cible en échec.
5. Conserver les résultats positifs pour les chemins non affectés. Relancer les cibles précédemment réussies si la correction change leurs entrées ou leurs dépendances.

Ne pas affaiblir les assertions, mettre à jour les snapshots à l’aveugle, élargir le périmètre à des échecs sans rapport ou ignorer silencieusement un échec pertinent. Fournir des preuves quand un échec est clairement préexistant ou sans rapport.

## Limites

Ne pas exécuter systématiquement la suite complète, le build global, le lint global, le formatage global, le typecheck global, la vérification Prisma ou Playwright lorsqu’une couche inférieure prouve le comportement. Les utiliser uniquement sur demande explicite ou lorsqu’une raison technique concrète empêche la validation ciblée.

Ne pas créer de tests uniquement pour augmenter les métriques de couverture. Ce workflow exclut les opérations Git.

## Rapport

Dans la synthèse de livraison, noter la révision, les contrôles pertinents, leurs résultats et limites, et tout échec ou preuve manquante. Inclure les décomptes uniquement si le runner les fournit de manière fiable.
