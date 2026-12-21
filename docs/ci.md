# CI TripDex — TD-5

Le [workflow CI](../.github/workflows/ci.yml) s’exécute sur les PR vers `develop`. Toutes les PR exécutent les suites unitaires complètes, typechecks et builds API/Web. L’analyse d’impact ajoute des campagnes sans jamais réduire ce socle.

| Job | Contrôles |
|---|---|
| API | Typecheck, suite unitaire complète, suite HTTP Nest avec frontières simulées, build |
| Web | Typecheck, suite unitaire complète, build avec configuration synthétique |
| Verdict | Réussite uniquement si le socle et chaque campagne requise ont réussi ; résumé des SHA de tête, de base et du commit testé |

Les deux jobs installent le lockfile avec `npm ci`. Le cache npm conserve les téléchargements, pas les installations du projet. Une nouvelle exécution annule la précédente pour la même PR. Le workflow n’utilise aucun secret applicatif ni identifiant de production et le jeton du dépôt est en lecture seule.

## Preuves et mesure

Pour le premier run GitHub, relever le lien, les SHA, le résultat de chaque job, la durée de bout en bout et la somme des durées des jobs. Cette référence servira à mesurer, sur des PR comparables, les minutes économisées et les campagnes non relancées après sélection ou réutilisation d’une preuve valide. Une absence de données n’est pas un gain mesuré ; une campagne encore hors CI n’est pas un rejeu évité.

## Campagnes du jalon 2

| Diff | PostgreSQL et Prisma | Playwright |
|---|---|---|
| Markdown de documentation ou tests unitaires Web seuls | Hors périmètre | Hors périmètre |
| API des projets de voyage seule | Projets de voyage | Hors périmètre |
| Interface du Planificateur seule | Hors périmètre | Deux scénarios Planificateur (1440 et 390 px) |
| Autre changement Web seul | Hors périmètre | Community, Explorer et Passport |
| Contrats, migrations, autres changements API, dépendances, CI, chemin ou diff non reconnu, risque élevé | Campagne complète qualifiée | Community, Explorer et Passport |

Les impacts se cumulent. Les labels `risk:high` et `risk:cross-cutting` ne peuvent qu’élargir la sélection. Le verdict refuse une sélection absente, un job requis manquant, ignoré, annulé ou en échec.

- **PostgreSQL :** conteneur 17 dédié, image par digest, port aléatoire sur loopback, identifiants fictifs générés et masqués. Chaque base est qualifiée avant son initialisation. La campagne contrôle la base vierge, le contrat et les intégrations. Si le hash de stockage change, elle initialise aussi le contrat de base de la PR, applique le chemin de migrations vers le contrat courant et le vérifie. Une modification de l’historique sans nouvelle cible de migration est refusée : elle demande une baseline explicitement revue. Les campagnes semées n’utilisent pas la base des projets ; le conteneur est supprimé à la fin.
- **Navigateur :** Chromium sur le runner, serveur Nuxt local sans `.env`, proxy de rejet et fixtures synthétiques. Le rapport JSON et les traces d’échec sont conservés sept jours. Toute exclusion ou résultat instable dans une suite sélectionnée fait échouer le job.
- **Limites :** le mode navigateur complet couvre uniquement Community, Explorer et Passport, pas les autres suites comme les smoke tests de création ou de couverture. Les campagnes excluent Storage et Auth réels, la concurrence transactionnelle dédiée et la suite photo villes qui exige des faits `TripCity` préexistants. PostgreSQL utilise le rôle administrateur synthétique du conteneur : les résultats ne prouvent pas la parité avec le rôle runtime de recette ou de production. Aucun rejeu complet de l’historique des migrations ni déploiement. Playwright ne prouve pas l’autorisation réelle du backend.

Le versionnement de livraison partira du `0.1.0` existant à la racine ; aucun changement de version ou tag n’est effectué ici.

Le premier passage hébergé et les checks de branche nécessitent les approbations de publication et de protection applicables. Un résultat local ne constitue pas un résultat GitHub Actions.
