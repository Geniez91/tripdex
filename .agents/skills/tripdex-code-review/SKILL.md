---
name: tripdex-code-review
description: Examiner un commit, une plage ou le worktree TripDex dans une tâche indépendante en lecture seule. Utiliser ce skill pour les revues demandées sur des changements d’implémentation significatifs, afin de détecter les régressions concrètes et de vérifier les invariants TripDex pertinents.
---

# Revue de code TripDex

Mener la revue indépendamment de l’implémentation. Rapporter les constats pour décision du Product Owner. Ne pas corriger les constats, modifier les fichiers applicatifs, indexer de changements ni modifier la base. Préserver les modifications présentes dans le worktree.

## Méthode

1. Choisir le mode de revue et consigner la baseline et la cible :
   - **PRE-COMMIT** (par défaut pour les jalons). Confirmer la baseline explicite. Utiliser `git status --short`, `git diff --cached <baseline>` et `git diff` pour relever les changements indexés et non indexés. Examiner le résultat suivi combiné avec `git diff <baseline>`. Lister les fichiers non suivis avec `git ls-files --others --exclude-standard` et ouvrir les nouveaux fichiers eux-mêmes. HEAD peut encore correspondre à la baseline.
   - **COMMIT REVIEW**. Examiner le commit demandé par rapport à son parent direct, ou la plage exacte demandée. L’isoler des changements ultérieurs et non commités.
   - Identifier séparément les changements sans rapport. Si un contenu du périmètre n’a pas pu être examiné, déclarer la revue incomplète, préciser l’omission et suspendre l’acceptation du checkpoint.
2. Lire AGENTS.md et examiner le code et les tests modifiés dans la révision revue. Suivre si nécessaire les consommateurs, les autorisations, la persistance et les contrats publics ou privés. Lire le schéma et les contrats générés lorsque le diff en dépend.
3. Vérifier les affirmations à partir des preuves transmises et du diff réel. Partir du verdict et des résumés CI ; vérifier la tentative et les SHA de tête, de base et testé, puis relier les jobs aux risques du delta. Consulter seulement les logs ou artefacts nécessaires. Ne pas rejouer une preuve adéquate ; une ancienne réussite ne valide pas un contrôle obligatoire du SHA courant. Utiliser un contrôle statique ou un test ciblé uniquement pour une question ouverte. Indiquer les limites dues aux mocks ou à une base de substitution.
4. Classer les constats significatifs par sévérité. Consigner séparément les problèmes préexistants, sauf si le commit les introduit ou les aggrave. Indiquer explicitement l’absence de constat significatif le cas échéant.

## Contrôles

- **Faits de voyage et confidentialité.** Le `Trip` constitue la source de vérité. Les visites sont explicites et l’historique par pays, ville et lieu découle de relations persistées. La consultation, la découverte, la matérialisation seule et la résidence ne créent pas de visites. Ne jamais déduire le `Place.cityId` canonique de la consultation. Les propriétaires peuvent lire leurs voyages privés. Les contrats publics et communautaires ne doivent pas les exposer. Le calcul du taux de complétion des villes ou lieux doit reposer sur un dénominateur fini et défendable. Les défaillances d’un fournisseur doivent dégrader le service sans risque et sans créer de nouveau risque de facturation.
- **Règles partagées.** Pour une règle modifiée, suivre les lectures et les mutations touchées. Vérifier le lecteur, la limite UTC, le sens du blocage et le filtrage avant la pagination ou la signature selon le cas. La réussite du test d’un helper ne suffit pas à établir que chaque consommateur applique la règle.
- **Correction et frontières.** Examiner selon le cas la propriété, les échecs et nouvelles tentatives, les cardinalités, les décomptes distincts, les voyages comprenant plusieurs pays, les revisites, les relations nullables, les race conditions et l’idempotence. Rechercher des risques concrets liés à une logique métier mal placée, à des contrats Prisma bruts exposés par inadvertance, à des lectures en double, à des requêtes N+1, à des abstractions inutiles ou à une logique propre à un fournisseur dans le domaine canonique.
- **Tests et périmètre.** Vérifier les cas négatifs et limites significatifs, si les mocks contournent ce que le test prétend prouver et si les assertions détecteraient une régression. Rechercher les changements sans rapport, les modifications générées parasites, le bruit dans les lockfiles, les secrets, les migrations risquées, les changements de schéma inutiles ou les rapports commités.
- **Frontend si pertinent.** Vérifier les états de chargement, d’erreur et de contenu vide, le comportement responsive, l’accessibilité, la navigation, la concordance des libellés avec les données et le bon usage de Vuetify et du thème. Signaler les défauts sans proposer de redesign.

Vérifier uniquement les dimensions pertinentes pour le diff. Écarter les préférences stylistiques, les hypothèses spéculatives sur la montée en charge, les refactorings spéculatifs et les demandes de commentaires ou de tests sans besoin concret.

## Rapport

Utiliser les sections suivantes :

- `# Revue de code TripDex — <commit>`
- `## Verdict` avec **PASS**, **PASS WITH MINOR FINDINGS**, **CHANGES RECOMMENDED** ou **BLOCKED**, suivi de 2 à 4 phrases.
- `## Constats` par sévérité. Utiliser `### [SEVERITY] Titre court` avec **Preuve** (chemin et lignes ou comportement pertinents), **Risque** (conséquence concrète) et **Recommandation** (correction minimale appropriée). Éviter les implémentations de remplacement volumineuses.
- `## Invariants vérifiés` avec les invariants pertinents et leur résultat.
- `## Évaluation des tests` avec les références et le périmètre des preuves réutilisées, les contrôles réellement nouveaux et les lacunes significatives.
- `## Évaluation du périmètre` précisant si le commit reste dans le périmètre prévu.
- `## Recommandation finale` avec l’une des décisions suivantes : accepter le checkpoint, corriger les constats avant le prochain jalon ou bloquer le checkpoint.

Un **BLOCKER** exige **BLOCKED**. Un constat **IMPORTANT** exige **CHANGES RECOMMENDED** ou **BLOCKED**. Résoudre ces deux niveaux avant d’accepter le checkpoint. Utiliser **PASS WITH MINOR FINDINGS** pour des constats mineurs uniquement et **PASS** pour une revue complète sans constat significatif.

Utiliser uniquement les niveaux de sévérité suivants :

- **BLOCKER** — violation d’un invariant produit, de la correction, de la confidentialité, de la sécurité ou de l’intégrité des données à corriger avant de poursuivre.
- **IMPORTANT** — défaut concret ou risque de régression significatif à corriger normalement avant le prochain jalon.
- **MINOR** — problème réel à faible impact, facultatif sauf s’il est trivial.
