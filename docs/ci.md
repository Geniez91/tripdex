# CI TripDex — TD-5

Le [workflow CI](../.github/workflows/ci.yml) s’exécute sur les PR vers `develop`. Toutes les PR exécutent les suites unitaires complètes, typechecks et builds API/Web. L’analyse d’impact ajoute des campagnes sans jamais réduire ce socle.

| Job | Contrôles |
|---|---|
| API | Typecheck, suite unitaire complète, suite HTTP Nest avec frontières simulées, build |
| Web | Typecheck, suite unitaire complète, build avec configuration synthétique |
| Verdict | Réussite uniquement si le socle et chaque campagne requise ont réussi ; résumé des SHA de tête, de base et du commit testé |

Les deux jobs installent le lockfile avec `npm ci`. Le cache npm conserve les téléchargements, pas les installations du projet. Une nouvelle exécution annule la précédente pour la même PR. Le workflow n’utilise aucun secret applicatif ni identifiant de production et le jeton du dépôt est en lecture seule.

## Validation de livraison et preuves

Après intégration du lot complet, réunir les contrôles locaux utiles et les résultats GitHub Actions dans une seule campagne de validation. Laisser la CI exécuter son socle et ses campagnes sans les reproduire systématiquement en local ; après correction, limiter les rejeux locaux aux entrées affectées. Le verdict CI reste nécessaire sur la révision à fusionner, avec approbation humaine du merge.

1. Relever la PR, le lien du run et sa tentative, les SHA de base, de tête et testé, puis le résultat et le périmètre de chaque job requis. Le résumé du Verdict indique les SHA testés et les campagnes sélectionnées. Un job explicitement hors périmètre n’est pas un test réussi.
2. Utiliser le résumé du job ou le rapport expurgé avant ses logs. Si un résultat manque ou échoue, transmettre seulement le job et l’étape concernés, leur diagnostic, la limite de la preuve et l’action restante. L’agent principal consolide une fois, corrige les anomalies et transmet uniquement la synthèse finale au Project Manager si un suivi Jira est demandé.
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

## Répétition de release — jalon 4

Le [workflow de répétition](../.github/workflows/release-rehearsal.yml) prépare des preuves et des archives, sans créer de tag, de GitHub Release ni de déploiement. Il ne dispose que de la lecture du dépôt. Le lancer manuellement **après approbation**, depuis `develop` ou `master`, avec :

- **`candidate_sha`** : SHA complet de la tête choisie. Une branche déplacée depuis l’approbation est refusée.
- **`baseline_sha`** : ancêtre distinct et audité avec un contrat Prisma. Prendre le dernier tag de release approprié lorsqu’il existe ; pour le premier essai, faire approuver explicitement le point de comparaison.
- **`version`** : version racine ou son candidat `-rc.N`, sans préfixe `v` dans le champ. Avec la version existante, utiliser par exemple `0.1.0-rc.1` ou `0.1.0`. Un tag déjà existant bloque la répétition de cette version.

La répétition force les campagnes complètes PostgreSQL/Prisma et Playwright indépendamment du diff ou des labels, en plus du socle API/Web. Les limites ci-dessus restent applicables. Les archives intermédiaires proviennent des builds du même SHA testé et de la même tentative ; elles ne sont pas un feu vert de livraison. L’artefact final, produit après un Verdict réussi, contient les archives API/Web, le brouillon de changelog, `release.json` (version, SHA candidat, SHA testé, baseline et run) et `SHA256SUMS`. En cas de rejeu hébergé, relancer **tous** les jobs pour produire les deux archives dans la même tentative. L’archive API contient `dist` : elle ne remplace pas l’installation des dépendances de production depuis le lockfile.

Pour le premier essai sans modifier `master`, la [PR interne #9](https://github.com/Geniez91/tripdex/pull/9) déclenche une répétition `0.1.0` dans le workflow CI ordinaire. Le déclenchement exige le dépôt d’origine, les branches `feature/TD-5-release-rehearsal` et `develop`, et ce numéro de PR ; un fork ou une autre PR ne peut pas activer ce chemin. Après réussite des deux campagnes complètes et du Verdict, le job d’assemblage vérifie les parents du commit de fusion temporaire. Son manifeste indique la tête de PR comme candidat et le commit de fusion temporaire comme SHA testé. L’artefact `release-preview-pr9-…` sert uniquement de preuve de répétition : il ne valide pas à lui seul un futur SHA de release.

Avant une vraie release, relire le brouillon, noter les incompatibilités et les migrations éventuelles, puis vérifier les sommes et faire approuver le SHA et la version. Le format de tag proposé est `vMAJOR.MINOR.PATCH`, ou `vMAJOR.MINOR.PATCH-rc.N` pour une préversion. Le workflow ne crée aucun tag et ne modifie pas le manifeste.

GitHub ne propose le déclenchement manuel que si le fichier de workflow existe sur la branche par défaut, actuellement `master`. Sa présence dans `develop` seule ne permet donc pas le premier essai manuel ; la propagation à `master` exige une autorisation distincte. [Documentation GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch)

Les checks de branche ne sont rendus obligatoires qu’après l’approbation applicable. Un résultat local ne constitue pas un résultat GitHub Actions.

## Matrice durable de couverture TD-17 / TD-20

Cette matrice est un registre de portee, et non une nouvelle campagne. Chaque
ligne conserve la revision effectivement controlee et les limites qui
empechent de transposer une preuve a une autre revision.

| Domaine / preuve | Niveau | Campagne ou rapport | SHA controle | Resultat | Perimetre | Limites | Statut TD-17 / TD-20 |
|---|---|---|---|---|---|---|---|
| Contrats et regles de visibilite | unit | TD-3 | `89e2b1abc121d31693b3fc90c9549cbda281d4e1` (historique) | PASS historique | Regles d'acces et plafond `Trip` | Pas une preuve du SHA de release; pas de campagne Auth/Storage | TD-17 historique; TD-20 insuffisant seul |
| Acces proprietaire a un Trip futur prive | unit | `apps/api/src/privacy/social-visibility.spec.ts` | Worktree courant, non commit | Scenario present dans le test source; resultat d'execution non relance/non disponible | Combine `tripVisibility: 'private'`, date future UTC et lecteur proprietaire; conserve les assertions lecteur, anonyme et blocage | Ne prouve pas Supabase/Auth reel ni l'absence de fuite dans toutes les projections | TD-20: couverture du code source presente; preuve d'execution actuelle et preuve 6C.4 encore manquantes |
| API et HTTP avec frontieres simulees | HTTP / unit | TD-5, run CI final `51078244507`, tentative 1 | `20ce6976c9325bbcbf450f4eb546d6626207e7bd` | PASS | Suites unitaires API/Web, HTTP Nest et builds | La base est substituee dans HTTP; pas de preuve PostgreSQL, Supabase reel ou autorisation runtime | TD-17 socle couvert; TD-20 partiel |
| Integrations PostgreSQL et Prisma | PostgreSQL | TD-2 / TD-5, campagnes qualifiees | Revisions historiques TD-2/TD-5; run final sous `20ce6976c9325bbcbf450f4eb546d6626207e7bd` | PASS selon les rapports reutilises | Base vierge, contrat, migrations et integrations | Role administrateur synthetique; pas de parite runtime/production, concurrence dediee ou Auth/Storage reels | TD-17 couvert; TD-20 ne prouve pas les projections sociales reelles |
| Navigateur avec API et session simulees | Playwright / API-session simulee | TD-5, campagne Chromium CI | `20ce6976c9325bbcbf450f4eb546d6626207e7bd` | PASS | Fixtures synthetiques, Nuxt local, Community / Explorer / Passport selon selection | Playwright ne prouve pas l'autorisation backend reelle; Auth/Storage reels exclus | TD-17 couvert; TD-20 insuffisant seul |
| Supabase local, lot 6C.2 | Supabase local | Rapport historique TD-2 / 6C.2 | SHA du rapport historique non disponible dans ce checkout | Preuve historique reutilisee | Campagnes locales isolees et nettoyage atteste selon rapport | Rapport non archive dans le depot inspecte; aucune transposition au SHA actuel | TD-17 contexte historique; TD-20 non probant |
| Supabase local, lot 6C.3 | Supabase local | Rapport historique TD-2 / 6C.3 | SHA du rapport historique non disponible dans ce checkout | Preuve historique reutilisee | Couvertures Storage reelles et nettoyage par prefixe | Pas de preuve de visibilite future ni d'absence physique de blobs orphelins; pas de transposition | TD-17 contexte historique; TD-20 non probant |
| Supabase local, lot 6C.4 | Supabase local | Rapports/logs 6C.4 identifiables | SHA/revision non disponible; marqueurs non retrouves | Preuve manquante | Releve TD-20 ci-dessous; harnais source seulement | Aucun rapport 6C.4 ne permet de confirmer `OWNER_PRIVATE` ou `FUTURE_UTC`, leur resultat ou leur rattachement au SHA controle | TD-17 contexte documentaire; TD-20 maintenir ouvert |
| CI finale | CI | Run `51078244507`, tentative 1 | SHA teste `20ce6976c9325bbcbf450f4eb546d6626207e7bd` | PASS | Socle API/Web, PostgreSQL et Playwright selectionnes | Reserves CI documentees; ne remplace pas Supabase local | TD-17 preuve controlee; TD-20 partiel |
| Repetition de release | release | Candidat `fd9a27be464b2c6c4fa5dd0304b949db6364e632`, merge `d2cbb43`, version `0.1.0`, artefact `17555427631` | SHA teste `20ce6976c9325bbcbf450f4eb546d6626207e7bd` | PASS | Archives API/Web, `release.json`, `SHA256SUMS` | Integrite et reproductibilite, pas autorisation de livraison ni preuve privacy Supabase | TD-17 recommandation de cloture; TD-20 ne change pas le verdict |
| Integrite des artefacts | release | Empreinte globale et quatre empreintes internes `SHA256SUMS` | `20ce6976c9325bbcbf450f4eb546d6626207e7bd` | PASS | Empreinte globale `a0c1f4860cdcf18e6a43fa5dad6fb8cbbf68d8609b39b9e0fb251a23839ca42d`; API, Web, `CHANGELOG.md`, `release.json` | Ne prouve que les octets attestes; ne transforme pas une preuve historique en preuve fonctionnelle courante | TD-17 couvert; TD-20 hors preuve fonctionnelle |

### Releve TD-20 des preuves 6C.4

Recherche limitee aux rapports/logs explicitement identifiables TD-2, 6C.2,
6C.3 et 6C.4: aucun rapport 6C.4 retrouve ne contient les marqueurs
`OWNER_PRIVATE` ou `FUTURE_UTC`. Les scenarios existent dans le harnais source,
mais leur resultat historique, leur SHA de campagne et leur rapport ne sont
pas une preuve disponible dans ce checkout.

| Preuve | Scenario observe | Resultat historique | Comparaison aux criteres actuels TD-20 | Verdict de portee |
|---|---|---|---|---|
| `OWNER_PRIVATE` | Scenario present dans le harnais: profil prive, puis lecture du Trip prive par son proprietaire. | Rapport 6C.4 identifiable non retrouve; resultat et SHA indisponibles. | Impossible d'attribuer une validation historique; le test unitaire courant couvre separement le proprietaire sur un Trip futur prive. | Preuve 6C.4 manquante. |
| `FUTURE_UTC` | Scenario present dans le harnais: Trip au jour UTC suivant, acces proprietaire et refus des projections lecteur/anonyme. | Rapport 6C.4 identifiable non retrouve; resultat et SHA indisponibles. | Impossible d'attribuer une validation historique ou de confirmer la non-fuite Supabase sur le SHA actuel. | Preuve 6C.4 manquante. |

Les criteres actuels exigent simultanement: proprietaire autorise pour ses
Trips futurs prives et publics; refus du lecteur non-proprietaire avant le
premier jour civil UTC; aucune fuite d'existence ou de projection; rapport
rattache au SHA controle. Le test source courant couvre le premier cas
prive, sans resultat d'execution relance dans cette mission, mais aucun rapport 6C.4 identifiable ne fournit la preuve Supabase
attendue: **TD-20 reste ouvert**.

### Historique != validation du SHA actuel

Les preuves TD-2, TD-3, 6C.2, 6C.3 et 6C.4 restent de l'historique de
couverture. Elles ne doivent pas etre presentees comme validation de
`20ce6976c9325bbcbf450f4eb546d6626207e7bd`. Les seules preuves rattachees ici
au SHA controle sont le run CI final, la repetition de release et les
empreintes d'artefacts; elles ne couvrent pas seules la campagne Supabase 6C.4.

### Recommandations de cloture

- **TD-17 :** cloture recommandee sous approbation; le socle CI, PostgreSQL,
  Playwright et la repetition de release sont documentes sur le SHA controle,
  avec leurs reserves.
- **TD-20 :** maintenir ouvert. Le test unitaire cible passe pour l'acces du
  proprietaire a un futur prive, mais la preuve Supabase 6C.4 reste manquante:
  `OWNER_PRIVATE` et `FUTURE_UTC` doivent etre retrouves ou rejoues sur un SHA
  controle, avec assertions explicites pour les futurs prives et publics du
  proprietaire, le refus non-proprietaire avant le jour UTC et l'absence de
  fuite. Aucune campagne 6C.4 n'a ete rejouee ici.
- **TD-21 / TD-22 :** restent ouverts avec leurs validations ciblees
  restantes; ils ne sont pas traites par ce document.
