---
name: prisma-change
description: Effectuer en sécurité les changements de contrat, de schéma et de base de données Prisma 8 de TripDex. Utiliser ce skill pour modifier la structure de persistance, régénérer le contrat Prisma, initialiser une base ou modifier son schéma. L’omettre pour le code applicatif qui se contente de lire via les repositories Prisma existants.
---

# Changements Prisma

Utiliser le workflow de contrat Prisma 8 de TripDex depuis `apps/api`. Commencer par classer la tâche. Éviter d’appliquer la même séquence à toutes les demandes liées à Prisma.

## Classer la tâche

Choisir une catégorie avant d’exécuter des commandes Prisma :

- **A. Inspection du contrat ou du schéma uniquement** — Inspecter `apps/api/src/prisma/contract.prisma`, `prisma.config.ts`, les artefacts générés et les migrations. Ne modifier ni le contrat ni la base.
- **B. Régénération du contrat** — La source du contrat a changé et seuls les artefacts générés doivent être régénérés.
- **C. Initialisation d’une nouvelle base** — Une base explicitement nouvelle et vide nécessite sa première application du contrat.
- **D. Mise à jour ou migration du schéma d’une base existante** — Une base existante doit être adaptée au changement de contrat prévu.
- **E. Vérification de la base** — Confirmer la cohérence ou diagnostiquer une dérive présumée sans modifier le schéma.
- **F. Changement applicatif uniquement** — Aucune modification de la structure de persistance. Ne pas exécuter de commande Prisma.

## Repères dans le dépôt

- Source du contrat : `apps/api/src/prisma/contract.prisma`.
- Artefacts générés et versionnés : `apps/api/src/prisma/contract.json` et `apps/api/src/prisma/contract.d.ts`.
- Configuration : `apps/api/prisma.config.ts`. Les scripts du package exposent `contract:emit` et `db:verify`.
- Les packages de migration versionnés et leurs références se trouvent dans `apps/api/migrations/app` et `apps/api/migrations/snapshots`.

Ne jamais modifier les artefacts générés du contrat à la main. Ne jamais utiliser l’ancienne commande `prisma migrate dev`.

## Procédures

### B. Régénération du contrat

1. Inspecter le changement de la source du contrat.
2. Depuis `apps/api`, exécuter `npx prisma contract emit`.
3. Inspecter le diff de `contract.json` et `contract.d.ts`. Le conserver uniquement s’il correspond au changement de source prévu.

Ne pas générer les artefacts quand la tâche n’affecte pas la source du contrat.

### C. Initialisation d’une nouvelle base

Suivre cette procédure uniquement si l’initialisation d’une nouvelle base est explicitement requise.

1. Générer le contrat courant si sa source a changé.
2. Exécuter `npx prisma db init --dry-run` et inspecter l’impact prévu.
3. Exécuter `npx prisma db init` uniquement si l’aperçu correspond à la nouvelle base prévue.
4. Exécuter `npx prisma db verify` lorsque la vérification est requise.

Ne jamais assimiler le travail courant sur une fonctionnalité utilisant une base TripDex existante à une initialisation.

### D. Mise à jour ou migration du schéma d’une base existante

1. Inspecter le contrat courant, l’historique des migrations, la base cible et déterminer s’il s’agit d’un environnement de développement local isolé ou d’une base partagée ou destinée à la revue. À la reprise, comparer la migration versionnée existante et le marqueur de la cible au contrat vérifié. Reprendre à la première étape inachevée. Ne jamais réappliquer une migration déjà vérifiée.
2. Effectuer le changement minimal de la source du contrat, puis exécuter `npx prisma contract emit` et inspecter le diff des artefacts générés.
3. Choisir la procédure selon l’objectif de livraison et la cible. Pour une synchronisation temporaire sur une base de développement locale isolée, utiliser `npx prisma db update --dry-run` pour prévisualiser. Inspecter chaque opération structurelle ou destructive et s’arrêter si l’impact est inattendu.
4. Pour cette seule synchronisation temporaire, appliquer la mise à jour locale revue avec `npx prisma db update`. Utiliser `npx prisma db update -y` uniquement après revue de l’impact et si une confirmation non interactive convient.
5. Pour un changement structurel destiné à être commité et déployé dans plusieurs environnements, produire et revoir une migration versionnée dans `migrations/app` avec le workflow Prisma 8 installé, même en développement local. Un `db update` sans historique ne peut pas livrer cette migration. Ne jamais l’utiliser sur une base partagée ou assimilable à la production.
6. Utiliser `npx prisma db verify` pour une vérification explicite ou un diagnostic de dérive. Un `db update` réussi vérifie déjà le schéma. Éviter de relancer mécaniquement la vérification.
7. Si le comportement applicatif change, invoquer `targeted-validation` pour les tests ciblés pertinents.

## Conditions d’arrêt de sécurité

- Ne jamais initialiser une base TripDex existante comme validation de routine.
- Ne jamais réinitialiser, supprimer ni recréer une base assimilable à la production ou appartenant à un utilisateur pour faire réussir une tâche.
- Inspecter les diffs des artefacts générés et de la base avant toute opération structurelle ou destructive.
- S’arrêter et signaler tout impact destructif inattendu, toute dérive ou toute ambiguïté sur la base cible indiqués par un aperçu ou une commande.
- Ne pas inventer de procédure de récupération. Consulter les instructions de la version installée de Prisma 8 et l’état précis de la migration avant de poursuivre.

## Rapport

Retourner une synthèse factuelle concise :

```text
Changement Prisma

- Classement de la tâche : <A-F / description>
- Régénération du contrat : DONE / N/A
- Initialisation de la base : DONE / N/A
- Mise à jour de la base : DONE / N/A
- Vérification de la base : PASS / N/A
- Artefacts générés inspectés : PASS / N/A
- Validation ciblée : PASS / N/A
- Impact destructif inattendu : NONE / <résumé>
- Verdict : PASS / BLOCKED
```
