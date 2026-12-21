# CI TripDex — TD-5, jalon 1

Le [workflow CI](../.github/workflows/ci.yml) s’exécute sur les PR vers `develop`. Pour ce premier jalon, toutes les PR exécutent le socle complet : il n’y a pas encore d’exemption pour la documentation ni de sélection par label.

| Job | Contrôles |
|---|---|
| API | Typecheck, suite unitaire complète, suite HTTP Nest avec frontières simulées, build |
| Web | Typecheck, suite unitaire complète, build avec configuration synthétique |
| Verdict | Réussite uniquement si API et Web ont tous deux réussi ; résumé des SHA de tête, de base et du commit testé |

Les deux jobs installent le lockfile avec `npm ci`. Le cache npm conserve les téléchargements, pas les installations du projet. Une nouvelle exécution annule la précédente pour la même PR. Le workflow n’utilise aucun secret applicatif ni identifiant de production et le jeton du dépôt est en lecture seule.

## Preuves et mesure

Pour le premier run GitHub, relever le lien, les SHA, le résultat de chaque job, la durée de bout en bout et la somme des durées des jobs. Cette référence servira à mesurer, sur des PR comparables, les minutes économisées et les campagnes non relancées après sélection ou réutilisation d’une preuve valide. Une absence de données n’est pas un gain mesuré ; une campagne encore hors CI n’est pas un rejeu évité.

Le socle n’exécute pas de vrai PostgreSQL, de migrations, de Playwright ni de release. La sélection des campagnes d’intégration et navigateur viendra ensuite, sans réduire les suites unitaires sur les PR métier. Le versionnement de livraison partira du `0.1.0` existant à la racine ; aucun changement de version ou tag n’est effectué ici.

Le premier passage hébergé et les checks de branche nécessitent les approbations de publication et de protection applicables. Un résultat local ne constitue pas un résultat GitHub Actions.
