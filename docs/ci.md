# CI TripDex — TD-5

Le [workflow CI](../.github/workflows/ci.yml) s’exécute sur les PR vers `develop`. Toutes les PR exécutent les suites unitaires complètes, typechecks et builds API/Web. L’analyse d’impact ajoute des campagnes sans jamais réduire ce socle.

| Job | Contrôles |
|---|---|
| API | Typecheck, suite unitaire complète, suite HTTP Nest avec frontières simulées, build |
| Web | Typecheck, suite unitaire complète, build avec configuration synthétique |
| Verdict | Réussite uniquement si le socle et chaque campagne requise ont réussi ; résumé des SHA de tête, de base et du commit testé |

Les deux jobs installent le lockfile avec `npm ci`. Le cache npm conserve les téléchargements, pas les installations du projet. Une nouvelle exécution annule la précédente pour la même PR. Le workflow n’utilise aucun secret applicatif ni identifiant de production et le jeton du dépôt est en lecture seule.

## Lire et transmettre les preuves

1. Relever la PR, le lien du run et sa tentative, les SHA de base, de tête et testé, puis le résultat et le périmètre de chaque job requis. Le résumé du Verdict indique les SHA testés et les campagnes sélectionnées. Un job explicitement hors périmètre n’est pas un test réussi.
2. Utiliser le résumé du job ou le rapport expurgé avant ses logs. Si un résultat manque ou échoue, transmettre seulement le job et l’étape concernés, leur diagnostic, la limite de la preuve et l’action restante. Codex consolide une fois ; le Developer corrige le delta, QA en vérifie indépendamment la couverture, et le Project Manager reprend la synthèse pour Jira.
3. Un résultat du bon SHA peut servir de preuve CI si le contrôle couvre le risque et a réussi. Si une ancienne preuve couvre des entrées inchangées, indiquer lesquelles et la réutiliser seulement pour éviter un rejeu local. Une modification de contrat, du lockfile, de la configuration, des fixtures ou de l’environnement peut invalider cette preuve ; ne jamais déduire qu’un ancien run satisfait un contrôle requis au nouveau SHA.

## Mesures observées

| Exécution GitHub, tentative 1 | SHA de tête | Résultat | Durée jusqu’au dernier job | Somme des durées des jobs | Temps de jobs simultanés |
|---|---|---|---:|---:|---:|
| [Run #2, socle](https://github.com/Geniez91/tripdex/actions/runs/50870293021) | `d9155f1` | 3 jobs réussis | 2 min 33 s | 4 min 33 s | 2 min 06 s |
| [Run #5, campagne complète](https://github.com/Geniez91/tripdex/actions/runs/50879102019) | `4bc901b` | 6 jobs réussis | 11 min 15 s | 17 min 32 s | 6 min 22 s |

Mesures issues des horodatages GitHub : durée entre `run_started_at` et la fin du dernier job ; somme des intervalles début–fin des jobs ; temps simultané = somme de ces intervalles moins la durée de leur union. Ce dernier chiffre mesure le travail exécuté en parallèle, **pas** des minutes de runner économisées ni une comparaison entre les deux runs, qui n’ont pas le même périmètre.

Pour mesurer les minutes économisées par la sélection ou le cache, comparer des runs de même périmètre de référence, sur le même type de runner et avec un état du cache connu, en distinguant durée écoulée et somme des temps des jobs. Pour les rejeux évités, noter le contrôle qui aurait été relancé, la preuve réutilisée et pourquoi ses entrées sont toujours valides ; ne compter qu’une fois la même décision. Le jalon 3 réutilise le run #5 sans rejeu local. Aucun gain chiffré de cache ou de sélection n’est encore établi ; une campagne hors périmètre ou une durée inconnue n’est pas une économie mesurée.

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

Les checks de branche ne sont rendus obligatoires qu’après l’approbation applicable. Un résultat local ne constitue pas un résultat GitHub Actions.
