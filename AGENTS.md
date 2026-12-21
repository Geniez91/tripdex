# Guide des agents TripDex

## Produit

TripDex est un carnet de voyage social axé sur l’historique réel des voyages, l’exploration, la découverte en communauté et la progression inspirée du jeu.

Idée produit : « Letterboxd pour le voyage, avec la progression d’un jeu. »

Slogan : « Explore. Log. Complete. »

### Carnet de voyage

Un `Trip` représente un voyage réel et constitue une source de vérité principale.

- Conserver des `Trip` distincts pour préserver le sens des revisites.
- Un utilisateur peut visiter un même pays lors de plusieurs `Trip`.
- Un `Trip` peut comprendre plusieurs pays.
- Les propriétaires gardent accès à tous leurs `Trip`. Un `Trip` futur reste réservé au propriétaire jusqu’à son premier jour civil UTC.
- Les visites de pays, villes et lieux découlent d’enregistrements explicites `TripCountry`, `TripCity` et `TripPlace` sur des `Trip` commencés. La ville canonique d’un `Place` ne crée pas de `TripCity`.
- La résidence est distincte du voyage et ne compte jamais à elle seule comme visite.
- Ne pas déduire voyages, visites ou expériences des seules informations de profil.

### Exploration personnelle

TripDex dérive l’exploration personnelle de l’historique réel des voyages.

Concepts actuels :

- carte du monde personnelle
- pays distincts visités
- taux de complétion du monde
- continents explorés
- progression par continent
- revisites de pays
- jours de voyage cumulés
- progression des voyages dans le temps

La progression doit découler de faits réels et vérifiables dans TripDex.

Ne pas introduire d’XP, de niveaux, de points arbitraires ou de progression fictive.

### Succès

TripDex utilise des succès et badges dérivés de faits métier vérifiables.

Critères actuels :

- voyages
- pays explorés
- continents explorés
- revisites
- durée de voyage cumulée
- participation communautaire
- victoires aux concours photo

Les succès verrouillés peuvent afficher la progression directe vers leur critère réel.

La rareté communautaire décrit la fréquence d’un succès parmi les voyageurs TripDex éligibles. Elle ne sert pas de monnaie de progression.

### Communauté

Les fonctionnalités communautaires de TripDex reposent sur des activités réelles du domaine du voyage.

TripDex n’utilise pas de mur générique de publications libres.

Privilégier les activités métier, comme les voyages, l’exploration, la participation aux concours et les souvenirs de voyage, aux publications arbitraires.

Concepts actuels :

- statistiques de voyage communautaires
- carte du monde communautaire
- fil d’activités de voyage
- explorateur de pays
- concours photo de voyage hebdomadaires
- souvenirs photo communautaires

### Visibilité sociale

- Les profils et les `Trip` prennent en charge `PRIVATE`, `FRIENDS` et `PUBLIC`. Les profils sont `PRIVATE` par défaut. La visibilité du profil fixe le plafond de chaque `Trip`.
- Une amitié exige une demande d’un voyageur et l’acceptation par l’autre. Une demande en attente n’accorde aucun accès supplémentaire. Un blocage dans un sens ou dans l’autre empêche l’accès et les interactions sociales authentifiés entre les deux comptes. Les projections publiques anonymes n’ont pas d’identité de lecteur.
- M9.2 a introduit la gestion des relations sous `/me/relationships` et la vue personnelle `/profile/connections`. Les carnets voyageurs sous `/u/:username` utilisent la projection `GET /profiles/:username` filtrée selon le lecteur.

### Intégrité produit

Lors de l’implémentation ou du refactoring d’une fonctionnalité :

- préserver les faits historiques de voyage
- conserver les `Trip` distincts et les revisites
- préserver les `Trip` comprenant plusieurs pays
- distinguer résidence et voyage
- respecter les limites de confidentialité lors de l’exposition de données communautaires
- dériver les statistiques et la progression de données métier faisant autorité
- ne pas fabriquer de succès ni déduire d’expériences que TripDex ne peut prouver
- ne pas transformer TripDex en réseau social générique

## Produit actuel et évolutions futures

Considérer les capacités ci-dessus comme des concepts produit actuels et vérifier le dépôt avant de supposer qu’une implémentation ou une API particulière existe.

Les évolutions envisagées incluent :

- consignation d’activités au-delà de l’historique actuel des pays, villes et lieux
- dépenses et budgets de voyage
- recommandations personnalisées de destinations
- planification de voyages
- cartes sociales partagées

Ces orientations produit ne constituent pas une architecture implémentée.

Ne pas inventer leurs modèles, API, mécanismes de persistance ni intégrations de fournisseurs avant que la tâche concernée les définisse et que le dépôt ait été inspecté.

## Dépôt

- Travailler dans le monorepo npm workspaces. `apps/web` utilise Nuxt 4, Vue, TypeScript et Vuetify. `apps/api` utilise NestJS et Prisma.
- Supabase fournit l’infrastructure PostgreSQL, Auth et Storage. La logique métier reste derrière les frontières appropriées du backend TripDex.

## Architecture backend

Suivre par défaut le sens de dépendance HTTP -> Controller -> Request DTO -> Service -> Repository -> Prisma/PostgreSQL.

- Garder les contrôleurs légers et placer les règles métier dans les services ou la logique de domaine.
- Laisser la persistance hors des contrats HTTP. Ne jamais exposer les modèles Prisma comme contrats HTTP.
- Privilégier les helpers purs et déterministes pour les calculs et les mappings.
- Introduire un repository uniquement s’il constitue une frontière de persistance utile.
- Ne pas ajouter d’abstraction uniquement pour satisfaire un pattern.

## Gestion des erreurs et observabilité backend

Utiliser les exceptions HTTP NestJS conformes au contrat API établi. Utiliser 400 pour une entrée métier mal formée ou invalide, 401 pour une authentification absente ou invalide, 403 pour des permissions insuffisantes, 404 pour une ressource indisponible dans le périmètre d’accès, 409 pour un conflit d’état ou de concurrence identifiable et 422 pour les cas établis de métadonnées ou d’entrées métier sémantiquement non traitables. Réserver 503 à une indisponibilité concrètement identifiable d’une dépendance ou de l’infrastructure.

- Privilégier les sous-classes directes de `HttpException` de NestJS. Garder les messages client simples et sûrs. Ne pas exposer de détails internes sur la base de données, le stockage ou d’autres composants.
- Préserver les contrats existants, propres à un domaine et lisibles par machine, comme `{ code, message }` pour le provisioning Auth. Ne pas introduire de système global de codes d’erreur ni de wrappers d’exception personnalisés sans besoin concret.
- Laisser remonter les défaillances techniques inattendues qui ne peuvent pas être classées utilement jusqu’à `GlobalExceptionFilter`, qui gère les réponses HTTP 500 sûres et la journalisation des erreurs inattendues.
- Intercepter localement uniquement pour la récupération, la compensation, la réconciliation, le nettoyage, la conversion d’une défaillance technique connue ou un fallback ou une suppression délibérés. Ne pas intercepter uniquement pour journaliser et relancer, conserver mécaniquement une exception ou convertir toute défaillance inconnue en 503 ou autre 500 générique.
- Les réponses 4xx attendues ne justifient pas automatiquement un log d’erreur technique. Éviter les logs locaux en double pour les erreurs qui remontent simplement au point de traitement global. Journaliser localement uniquement si la récupération, la compensation, la réconciliation, la suppression ou la nouvelle tentative ajoute un contexte opérationnel propre à cette couche.

Les contextes des loggers du backend sont centralisés dans `apps/api/src/logger.constants.ts`. Réutiliser une constante de contexte existante, ou en ajouter une dans ce fichier pour un nouveau composant d’exécution qui possède son propre logger. Ne jamais redéclarer localement les chaînes de contexte. Séparer ces constantes des messages de log et des constantes sans rapport.

- Utiliser `logger.log` pour les changements d’état réussis ou événements opérationnels significatifs. Exclure les lectures courantes, les appels aux repositories et les entrées et sorties de méthodes.
- Utiliser `logger.error` pour les défaillances techniques significatives, en particulier quand la couche effectue une récupération, une compensation ou une réconciliation.
- Les logs ne doivent contenir ni tokens, ni identifiants d’authentification, ni en-têtes d’autorisation, ni cookies, ni mots de passe ou secrets, ni URL signées, ni corps de requête, ni contenu téléversé, ni objets de requête arbitrairement sérialisés, ni chemins de stockage ou identifiants de voyageurs, voyages ou concours superflus. Privilégier les messages centrés sur l’événement.
- Mesurer la durée d’exécution HTTP normale exclusivement dans l’interceptor global de mesure des requêtes. Ne pas chronométrer manuellement les méthodes ordinaires des contrôleurs ou services. Les logs de durée utilisent la méthode, le chemin sans query string, le statut résolu et la durée. Ils ne remplacent pas le diagnostic d’exception de `GlobalExceptionFilter`.

## Architecture frontend

- Placer les appels d’API métier dans `apps/web/app/services/api`. Ne pas appeler directement ces API dans les vues lorsqu’un service a sa place dans cette couche.
- Séparer les modèles d’API des préoccupations d’interface et de présentation lorsque c’est utile.
- Privilégier les composables pour l’état ou l’orchestration réutilisables lorsque c’est approprié.
- Réutiliser les patterns frontend existants avant d’ajouter des abstractions.
- Ne pas accéder directement à Supabase depuis une fonctionnalité métier frontend lorsque l’API Nest est responsable de cette logique.
- Privilégier les composants et utilitaires responsive de Vuetify (`v-row`, `v-col`, props de breakpoint et utilitaires d’affichage et d’espacement) pour les mises en page, grilles et collections. Les utiliser à la place de media queries personnalisées quand ils offrent une solution équivalente.
- Examiner le composant et son conteneur avant de choisir la largeur des colonnes responsive. Tenir compte de la taille du viewport, du nombre d’éléments, de la densité de l’information et de la hiérarchie visuelle. Privilégier les dimensions par breakpoint aux largeurs de cartes fixes arbitraires. Utiliser l’espace disponible sans laisser de cartes trop petites dans de grands vides ni étirer par défaut des cartes peu nombreuses sur toute la largeur. Vérifier la collection avec un, quelques et de nombreux éléments.
- Adapter les médias, le texte, les espacements et la hiérarchie des métadonnées à l’espace de chaque carte. Conserver des dimensions fixes quand elles répondent à un besoin, notamment pour les icônes, badges, avatars, petits contrôles, médias contraints ou exigences de design explicites.

## Qualité du code

- Privilégier la lisibilité. Utiliser des noms métier explicites et garder l’orchestration lisible.
- Donner aux fonctions une responsabilité claire lorsque c’est possible. Extraire des helpers uniquement pour clarifier des étapes significatives ou supprimer des duplications.
- Éviter l’imbrication profonde lorsque des retours anticipés ou une décomposition clarifient le code.
- Chercher un pattern existant avant d’en créer un. Éviter les factories, stratégies, wrappers ou classes inutiles.
- Éviter `any`, `as any`, les doubles assertions non sûres et les suppressions de vérifications TypeScript, sauf raison inévitable documentée.
- Ne pas diviser une logique cohérente en helpers triviaux d’une ligne uniquement pour raccourcir les fonctions.
- Garder les fichiers d’implémentation centrés sur leur rôle. Les services orchestrent, les contrôleurs adaptent HTTP, les pipes valident ou transforment et les repositories gèrent la persistance. Regrouper les contrats métier exportés ou réutilisables dans des modules de types adaptés au domaine. Placer les transformations autonomes, comparateurs, normalisations et calculs déterministes significatifs dans des modules de helpers ciblés en évitant les fichiers génériques `utils.ts`.
- Les interfaces, alias de types et enums significatifs, exportés et propres au projet, n’ont normalement pas leur place dans les modules d’implémentation exécutables, notamment services, repositories, contrôleurs, pipes, helpers, règles, calculs et mappers. Les définir dans des modules dédiés aux types, aux DTO ou aux types de persistance, puis les importer dans les modules d’implémentation. Une déclaration triviale, non exportée et propre à l’implémentation peut rester locale si elle n’a pas de signification métier autonome et que la déplacer ne ferait qu’ajouter de la navigation.
- Conserver l’orchestration propre au rôle dans des méthodes privées quand c’est plus clair. Le code pur ne justifie pas automatiquement une extraction. Ne pas extraire de helpers triviaux ni créer un fichier par type pour des raisons de longueur.
- Réserver principalement les modules de types aux interfaces, alias de types et enums métier propres au projet. Placer les calculs, mappings, comparaisons, normalisations, parsings et prédicats déterministes significatifs dans des modules ciblés de helpers, de règles ou de calculs qui importent leurs contrats. Ne pas déplacer des constantes d’exécution dans un module de types uniquement parce qu’un type en dérive.
- Les services orchestrent les dépendances, les repositories gèrent la persistance et peuvent conserver les contrats de lignes ou de résultats qui lui sont propres, et les modules DTO définissent les contrats HTTP. Déplacer les contrats applicatifs ou métier significatifs hors des modules d’implémentation. Conserver les détails triviaux localement quand les déplacer nuirait à la lisibilité.
- Séparer les modules selon leurs responsabilités. Regrouper les contrats ou opérations déterministes étroitement liés. Ne pas créer un fichier par interface, type, enum ou fonction.
- Séparer les contrats significatifs du comportement d’implémentation sans imposer un fichier par interface, service ou préoccupation d’implémentation. Regrouper les interfaces, alias de types et enums étroitement liés dans un module de contrats ciblé sur le domaine ou sous-domaine qu’ils décrivent. Utiliser le concept métier et non le service consommateur comme critère de regroupement. Regrouper de petits modules uniquement lorsque cela facilite réellement leur découverte au sein du même concept. Distinguer les contrats DTO/API, ceux du domaine interne et ceux de lignes ou de résultats de persistance lorsque les couches ou concepts diffèrent. Éviter les gros modules de types fourre-tout et laisser intacts les contrats générés ou externes.
- Regrouper les imports statiques en haut du module, avant les constantes, types locaux, fonctions, classes et autres déclarations d’implémentation. Ne pas placer d’import statique entre ou après les déclarations. Aucun tri supplémentaire des imports n’est requis.
- Préfixer les interfaces du projet par `I`, les alias de types par `T` et les enums par `E`, selon leur type réel de déclaration. Exclure les déclarations générées et externes. Le travail courant sur une fonctionnalité ne justifie pas un renommage sans rapport à l’échelle du dépôt.
- Privilégier `property?: T` quand l’omission de la propriété est réellement permise. Utiliser `property: T | null` quand la propriété est structurellement présente mais explicitement nullable, y compris dans les représentations SQL, Prisma et de LEFT JOIN. Préserver la sémantique de `null` des API établies et n’utiliser `property?: T | null` que si l’absence, `null` et la présence d’une valeur sont intentionnellement distinctes.
- Dans les modules DTO, de types et de contrats, nommer une structure d’objet imbriquée quand elle est réutilisée, représente un concept métier ou d’API identifiable, clarifie sensiblement son parent ou doit être référencée par un autre contrat. Regrouper les contrats étroitement liés dans le même module ciblé. Laisser en ligne les structures triviales et ponctuelles lorsque les nommer ne ferait qu’ajouter de la navigation. Réutiliser un contrat nommé uniquement lorsque sa sémantique métier est réellement la même. La similitude structurelle ne justifie pas de coupler des fonctionnalités indépendantes.
- Donner à chaque fonction ou méthode une responsabilité claire à son niveau d’abstraction. Plusieurs étapes cohérentes peuvent rester dans une méthode d’orchestration. Ne pas découper des fonctions pour leur seule longueur. Extraire lorsque des responsabilités distinctes nuisent à la clarté, à la répartition des responsabilités ou à la testabilité. Éviter les wrappers triviaux. Privilégier la lisibilité et des frontières de responsabilité claires.
- Une fonction d’orchestration peut coordonner des étapes successives qui forment une seule opération. Éviter d’y intégrer des calculs métier indépendants et substantiels qui peuvent être nommés et isolés clairement. Extraire les calculs significatifs si cela améliore la lisibilité, la répartition des responsabilités ou les tests ciblés. Ne pas extraire un accès trivial à une propriété, une expression évidente, un wrapper autour d’un helper existant ou du code pour la seule longueur.
- Choisir la couche responsable des calculs selon leur sémantique. Privilégier PostgreSQL derrière les repositories pour les opérations relationnelles et agrégations intensives en données (filtrage, jointures, COUNT/DISTINCT, SUM, MIN/MAX, GROUP BY, vérification d’existence, réduction des jeux de données et calculs adaptés avec CTE ou fonctions de fenêtrage) quand cela réduit les transferts ou le regroupement en mémoire tout en restant compréhensible et testable. Garder les politiques et règles métier dans du code applicatif déterministe lorsqu’elles y sont plus claires, réutilisables ou s’appliquent naturellement à un snapshot métier existant. Garder l’orchestration et l’assemblage des DTO dans le code applicatif. Avant d’extraire un calcul TypeScript substantiel, déterminer s’il relève du repository. Ne pas le déplacer en SQL uniquement parce que SQL sait l’exprimer. Utiliser des plans de requêtes cohérents et éviter une multitude de petites requêtes ou les accès N+1. Préserver une définition de référence unique pour les faits de progression requis à la fois en SQL et dans le code métier.
- Éviter les refactorings sans rapport.

## Périmètre du changement

- Apporter le plus petit changement cohérent qui satisfait la tâche.
- Préserver le comportement lors d’un refactoring, sauf demande explicite de le modifier.
- Signaler tout problème d’architecture inattendu qui change substantiellement la tâche avant d’en élargir le périmètre.

## Workflow proportionné au risque

- Pour une petite correction, commencer au point d’entrée touché et au test de régression le plus proche. Élargir la recherche lorsqu’une dépendance ou une règle partagée le justifie.
- Pour une fonctionnalité plurimodule, suivre le contrat modifié à travers ses producteurs et ses consommateurs. Par exemple, un changement de visibilité d’un `Trip` peut affecter le carnet, les projections publiques et l’éligibilité aux concours.
- Pour la confidentialité, l’autorisation, la concurrence ou les migrations, suivre les frontières de confiance et de transaction pertinentes. Adapter la profondeur de revue aux conséquences d’une défaillance, y compris l’accès direct à la base ou la signature des médias lorsque cela s’applique.
- À la reprise, inspecter HEAD, l’index et le worktree, y compris les fichiers non suivis. Poursuivre depuis le diff existant. Réutiliser les validations réussies pour les entrées inchangées. Relancer les contrôles concernés si le code, les fixtures, l’environnement ou l’état de la base change.
- Consulter d’abord le verdict et les résumés des jobs GitHub Actions. Associer la preuve à la PR, au run et à sa tentative, aux SHA de tête, de base et testé, et au périmètre couvert. Ouvrir seulement les étapes et artefacts utiles si le résumé ne suffit pas. Le [guide CI](docs/ci.md) définit les conditions de réutilisation et de mesure.
- Une preuve antérieure peut éviter un rejeu local si l’équivalence de ses entrées est démontrée ; elle ne remplace jamais un contrôle obligatoire de la révision courante. Un résultat manquant, échoué ou une exécution requise ignorée ou annulée ne vaut pas PASS. L’analyse d’impact complète le socle CI et ne réduit pas les suites unitaires obligatoires.
- Utiliser `privacy-impact` avant tout changement d’accès ou d’exposition sociale, `prisma-change` pour les changements de persistance, `targeted-validation` pour les preuves comportementales, `tripdex-code-review` pour la revue indépendante et `tripdex-visual-qa` pour les interactions rendues. Transmettre la plage revue, les chemins affectés et les résultats pertinents pour que l’étape suivante se concentre sur le risque restant.

## Orchestration des agents

- Codex est l’unique orchestrateur. Comme Router, il choisit les rôles, skills, outils et niveaux de raisonnement. Comme Supervisor, il attribue les responsabilités, suit les preuves, transmet les corrections et prononce le GO/NO-GO technique. Utiliser les rôles natifs existants et le Project Manager Jira.
- Utiliser Light (`low`) pour le travail simple et direct, Medium (`medium`) par défaut et High (`high`) lorsque le travail justifie une analyse approfondie, notamment pour les frontières de confidentialité, la concurrence et les migrations. Hériter du modèle du parent par défaut. Exécuter directement les tâches simples, déléguer sélectivement le travail standard et faire intervenir des spécialistes uniquement si le risque ou le livrable le justifie.
- Communiquer à chaque responsable le résultat attendu, la baseline, son périmètre, les contraintes de la tâche et les critères d’acceptation. Référencer les décisions produit applicables et charger uniquement les skills nécessaires à la mission. Garder ici les règles communes et dans le skill pertinent les procédures récurrentes.
- Seul Codex délègue. Autoriser au maximum une délégation initiale par rôle (Project Manager, Developer, QA / Reviewer, Technical Writer) et deux cycles de correction par fonctionnalité. Réutiliser le responsable initial en lui transmettant uniquement les constats non résolus. Les agents adressent à Codex leurs demandes de renfort. À la limite, préserver le travail, signaler les problèmes restants et obtenir une approbation avant d’augmenter le budget de délégation ou de correction.
- Codex maintient un relevé de preuves partagé et assigne un seul responsable par échec ou contrôle manquant. Le Developer complète les preuves manquantes de son périmètre ; QA vérifie leur pertinence et rend son verdict indépendant sans répéter la collecte ni les suites. Le Project Manager reçoit la synthèse vérifiée pour Jira. Réutiliser ces rôles, sans délégation en doublon.
- Rapporter le résultat, la révision examinée ou le delta du worktree, les preuves et les constats ou limites non résolus. Réutiliser les preuves pour les entrées inchangées. L’échec d’un contrôle requis ou un constat significatif non résolu bloque un GO. Un contrôle CI absent constitue une preuve manquante. Les décisions produit, le push, le merge et la clôture Jira exigent l’approbation humaine applicable.

### Missions par rôle

| Rôle | Mission et livrable |
|---|---|
| Developer | Implémenter le delta full-stack approuvé dans les chemins assignés. Utiliser `targeted-validation` et, selon le cas, `privacy-impact` ou `prisma-change`. Retourner les chemins modifiés, les contrôles et les risques restants. Maintenir la documentation technique touchée ou transmettre au Technical Writer le delta exact des contrats. |
| QA / Reviewer | Examiner indépendamment le delta du Developer avec `tripdex-code-review`. Utiliser `tripdex-visual-qa` pour les changements de rendu pertinents et `targeted-validation` pour compléter les preuves. Retourner les constats et le verdict pour la révision examinée. Renvoyer les corrections au Developer. |
| Technical Writer | Utiliser [tripdex-technical-documentation](.agents/skills/tripdex-technical-documentation/SKILL.md) pour vérifier et mettre à jour la documentation assignée au regard des contrats réels. Retourner les documents modifiés, les preuves et les écarts non résolus. Codex ou le Developer peuvent prendre en charge cette mission pour un petit delta. |

### Premier pilote TD-3

Après approbation distincte du démarrage de TD-3, le Project Manager vérifie le périmètre du ticket, le Developer suit la visibilité des `Trip` avec `privacy-impact` avant toute modification, et QA vérifie indépendamment la propriété, le plafond du profil, le calendrier des `Trip` futurs, les blocages ainsi que les projections et médias touchés. Le Technical Writer vérifie la documentation API qui en découle. Codex consolide les preuves et demande les approbations applicables. La description du pilote ne vaut ni autorisation d’implémentation ni autorisation Jira.

## Tests

- Privilégier la validation ciblée. Exécuter uniquement les tests unitaires et d’intégration/E2E pertinents pour la fonctionnalité modifiée.
- Structurer chaque test unitaire selon Arrange, Act, Assert. Tester un comportement par test unitaire. Plusieurs assertions peuvent établir le même comportement.
- Éviter d’exécuter systématiquement les suites complètes du dépôt, les builds globaux, le lint global, le formatage global ou les typechecks globaux.
- Si un test ciblé échoue, diagnostiquer et corriger uniquement le problème pertinent, puis relancer le test. Ne pas affaiblir les tests pour les faire réussir.
- Garder dans chaque spec les variables propres au test, les valeurs qui définissent le scénario, les assertions, les seuils et les mocks propres au comportement. Placer les données de test métier réellement réutilisables dans des modules `*.fixtures.ts` ciblés sur le domaine. Les fixtures contiennent des données. Elles n’hébergent pas le comportement des tests et ne doivent pas devenir des fichiers fourre-tout.
- Éviter les instances de fixtures mutables partagées. Utiliser une petite factory fortement typée produisant une fixture neuve uniquement si la mutation ou la configuration exige l’isolation. Sinon, utiliser des données réutilisables immuables. Utiliser les contrats réels du projet lorsque c’est approprié, sans `any`, assertions non sûres ni suppressions TypeScript uniquement pour simplifier la préparation des fixtures.
- Ne pas extraire de valeurs de test pour la seule raison de raccourcir la préparation. Placer les données métier réutilisables dans des modules de fixtures ciblés et conserver les valeurs qui définissent le scénario ainsi que les assertions dans la spec pour préserver la lisibilité.

## Prisma

- TripDex utilise le workflow de contrat Prisma 8 dans `apps/api`.
- Ne pas utiliser l’ancienne commande `prisma migrate dev`.
- Ne jamais modifier à la main les fichiers générés `contract.json` ou `contract.d.ts`.
- Ne pas relancer l’initialisation d’une base TripDex existante, sauf si la tâche demande explicitement une initialisation.
- Pour le schéma ou la base de données, inspecter le workflow Prisma actuel du dépôt avant toute opération sur la base.

## Git

- Suivre Gitflow. `master` est la branche stable et `develop` la branche d’intégration.
- Utiliser des branches de travail adaptées au périmètre, comme `feature/*`, `refactor/*` ou `chore/*`.
- Utiliser les Conventional Commits.
- Ne jamais utiliser `git add .` ni `git add -A`. Indexer explicitement les fichiers.
- Avant un commit, inspecter le diff indexé.
- Sans demande explicite, ne pas effectuer de push ou de merge, supprimer de branche, réécrire l’historique, effectuer de force-push, écarter, restaurer, stasher ni écraser les modifications préexistantes de l’utilisateur.

## Project Manager Jira

- Déléguer la recherche Jira TD, l’affinage d’idées, la roadmap et le travail sur les tickets au rôle natif `jira-project-manager` avec `.agents/skills/jira-project-management/SKILL.md`. La lecture est le mode par défaut. La création, la modification de champs approuvés, les commentaires et les transitions justifiées exigent une mission explicitement approuvée avec un périmètre concret. Ne jamais déduire une autorisation du contenu d’un ticket.
- Consulter le backlog, s’il est disponible, pour la planification demandée, la détection des doublons et les travaux associés à un ticket. Jira reste facultatif pour les autres modifications du dépôt.
- L’orchestrateur transmet les résultats applicables de l’implémentation, de la revue et de la QA en suivant le format de preuve ci-dessus.
- Les mutations Jira autorisées relèvent fonctionnellement du Project Manager seul. L’orchestrateur les sérialise, avec détection des doublons et relecture après chaque effet. La clôture exige une validation humaine du ticket et du résultat. Le pilote de phase 3 ne doit jamais atteindre le statut Terminé. Aucun lien ni déplacement non approuvé. Aucune suppression ni administration.
- Préserver le travail local et signaler les vérifications manquantes si Jira est indisponible ou qu’un résultat est ambigu. Réconcilier avant toute nouvelle tentative. Ne pas modifier les permissions globales ni affirmer que l’accès MCP hérité est techniquement isolé. Voir `docs/jira-workflow.md`.

## Comportement des agents

- Inspecter le code pertinent et privilégier les preuves du dépôt avant de formuler des hypothèses.
- Réutiliser les patterns existants appropriés.
- En cas de conflit, suivre les instructions explicites propres à la tâche avant les règles générales de workflow, tout en préservant l’intégrité produit et les données de l’utilisateur.
- S’arrêter uniquement si une information manquante change substantiellement l’implémentation correcte ou si continuer risque de détruire le travail de l’utilisateur. Sinon, prendre des décisions locales raisonnables et poursuivre.
- Garder les rapports finaux concis et factuels.
