# TD-2 — Qualification locale Auth/Storage

Ce projet utilise les six digests Linux AMD64 approuvés dans compose.yaml.
Toutes les images fonctionnent avec pull_policy: never. Le projet
tripdex-td2-auth-storage ne publie aucun port et ne réutilise ni répertoire,
ni volume, ni base du lot 5. Les deux réseaux internes sont distincts.
Aucun serveur Nuxt/Nest et aucun navigateur ne démarre avec Compose.

Références : Compose officiel Supabase (supabase/supabase, docker/docker-compose.yml)
et scripts roles.sql/jwt.sql ; Storage v1.98.7, Dockerfile Noble Playwright
v1.63.0, et image officielle Nginx. Auth utilise une confirmation synthétique
automatique, pas de SMTP/OAuth. Storage utilise PostgreSQL et le disque, sans
transformation d’image. PostgREST est conservé comme service interne distinct ;
la passerelle n’expose que /auth/v1 et /storage/v1. Le rôle PostgREST n’est ni
propriétaire ni superutilisateur. La base applicative est fermée à PUBLIC ;
la qualification prouve aussi que son rôle runtime ne peut pas se connecter
à postgres. Ne jamais utiliser un identifiant ou des données de production.

## Préparation des dépendances — phase séparée, avec approbation Internet

Un volume Docker dédié conserve les dépendances Linux (glibc/AMD64), jamais
les node_modules Windows. Le script exporte uniquement les quatre manifestes
Git (trois package.json et le lockfile) et monte ces entrées en lecture seule.
Il ne monte ni le dépôt, ni .env, ni credentials, ni socket Docker.

Depuis ce dossier, PowerShell : lancer Prepare **seulement après approbation
explicite de l’accès au registre npm**. Le volume doit être neuf ; une
préparation partielle est conservée et exige réconciliation, jamais un prune.

    .\prepare-runner.ps1 -Mode Prepare -AllowNpmRegistry
    .\prepare-runner.ps1 -Mode Qualify

Prepare utilise un réseau temporaire dédié avec accès npm, sans rejoindre
les réseaux des lots 5 ou 6. npm ci utilise le lockfile et ignore les scripts
de cycle de vie (notamment les postinstall Nuxt/Prisma), n’installe pas de
navigateur et ne modifie pas le lockfile. Les dépendances natives optionnelles
Linux restent incluses. Qualify est une autre exécution avec --network=none
et le volume en lecture seule : Node compatible (24.11 minimum sur la branche
24), lockfile, graphe npm, modules natifs et démarrage Chromium. Aucune
installation pendant Qualify. L’export des sources et la génération Nuxt
ou Prisma pour démarrer les applications relèvent de la phase métier
ultérieure ; le volume de cette préparation contient seulement les
manifestes et les dépendances.

## Qualification locale — après approbation explicite du démarrage

Depuis ce dossier, PowerShell, sans variables TD2_, COMPOSE_, DOCKER_ ou proxy
héritées ; ACL du dossier .local limitées au compte propriétaire et SYSTEM.
La commande suivante crée des secrets strictement locaux, sans les afficher
ni remplacer un fichier existant (jetons valables sept jours). Ne pas
l’exécuter contre une base préparée avec d’autres secrets.

    node --test qualify.test.mjs
    node prepare-secrets.mjs
    node qualify.mjs receipt

Le reçu candidat contient les hachages des entrées et les IDs locaux, pas les
secrets. Après inspection et approbation, enregistrer ce JSON exact (UTF-8)
dans .local/receipt.json. Aucun démarrage pendant ces contrôles.
Vérifier le code de sortie de chaque commande avant de poursuivre :

    node qualify.mjs preflight
    $td2 = @('--context','desktop-linux','compose','--project-name','tripdex-td2-auth-storage','--env-file','.local/compose.env','-f','compose.yaml')
    docker @td2 up -d --no-build --pull never db

Attendre la disponibilité locale du PostgreSQL neuf, puis :

    node qualify.mjs bootstrap-db
    docker @td2 up -d --no-build --pull never
    node qualify.mjs network
    node qualify.mjs bootstrap-bucket
    node qualify.mjs qualify

bootstrap-db refuse une pile autre que DB seule et revalide image, réseau,
volume et cible SQL avant écriture. Si le bootstrap échoue à mi-course,
réconcilier explicitement ; ne pas réexécuter à l’aveugle ni effacer le volume.
La qualification réseau exige que le témoin réponde dans son espace réseau
et soit inaccessible depuis le runner, sans route par défaut IPv4/IPv6 ;
elle n’envoie aucun trafic Internet. bootstrap-bucket crée le bucket privé
uniquement si absent ; toute dérive de configuration est un échec.
qualify vérifie ensuite Auth, le bucket et la base applicative encore vide.
node qualify.mjs runner est une opération distincte pour réseau et runner.

Aucune écriture de schéma TripDex ni test métier n’est effectuée ici. Pour la
phase suivante, lancer Nuxt et le navigateur avec un environnement filtré,
sans clé de service ni DATABASE_URL. Ne publier ni logs Docker bruts,
ni jetons, ni URL signées. Arrêt : docker @td2 stop ; aucune suppression.

## Requalification ciblée des ACL et de la pile existante

Depuis le compte Windows propriétaire, **après approbation explicite des
modifications ACL**, avec la pile 6C.1 inchangée :

    .\local-acl.ps1 -Mode Secure -Apply -RequireSecret -RequireReceipt
    .\local-acl.ps1 -Mode Check -RequireSecret -RequireReceipt

Le mode Secure ne traite que .local, compose.env et receipt.json. Il refuse
les autres propriétaires et les points de réanalyse. Il vérifie les SHA256
des deux fichiers avant et après, sans afficher les empreintes ni les valeurs.
Le générateur refuse un dossier absent ou non protégé ; pour une nouvelle
installation, créer .local vide puis appliquer la procédure ACL avant de
générer les secrets. Ne pas régénérer les secrets du cluster existant.

Produire ensuite un nouveau candidat avec `node qualify.mjs receipt`.
L'empreinte de compose.env et les six IDs d'images doivent être identiques
à celles de l'ancien reçu ; vérifier également que les changements de code
sont ceux approuvés. Le nouveau champ configSha256 atteste le Compose résolu
en environnement filtré. Après approbation, sauvegarder l'ancien reçu dans
le dossier protégé et remplacer le contenu de receipt.json (UTF-8 sans BOM).
Puis :

    node qualify.mjs attest

Cette commande ne relance ni runner/Chromium, ni réseau actif, ni SQL, ni
bootstrap Storage. Elle compare la configuration Docker et les environnements
aux valeurs résolues, vérifie les sources/destinations exactes et les SHA256
des fichiers vus dans les conteneurs. Les autres commandes de qualification
attestent elles aussi les cibles avant leurs sondes ou écritures, puis ciblent
les mêmes IDs de conteneur. Un écart bloque la suite : examiner son code sans
publier de docker inspect/config brut. Si une recréation de conteneur est
nécessaire, demander l'autorisation séparément et conserver les volumes.

## Dette temporaire : Chokidar dans le graphe Linux

`PASS WITH KNOWN DEBT npm-graph` accepte exclusivement le code npm 1 /
ELSPROBLEMS et l'unique problème `invalid: chokidar@5.0.0 /suite/node_modules/chokidar`.
L'arbre installé doit contenir exactement ces trois arêtes invalides
vers ce même Chokidar 5.0.0 racine :

| Emplacement du consommateur | Version |
| --- | --- |
| `node_modules/@angular-devkit/schematics-cli/node_modules/@angular-devkit/core` | 19.2.27 |
| `node_modules/@angular-devkit/schematics/node_modules/@angular-devkit/core` | 19.2.27 |
| `node_modules/@nestjs/schematics/node_modules/@angular-devkit/core` | 19.2.24 |

Pour chacune, le peer `chokidar: ^4.0.0` doit être optionnel dans le
lockfile et le manifeste installé. Ces entrées sont identiques dans
`origin/develop` à `2eb63791ccfe094ffab517f88028837b91688b7c`.
Un autre problème npm, une arête supplémentaire ou manquante, ou un
changement de version, d'emplacement ou de contrainte reste bloquant.

Retirer l'exception dans un lot de dépendances dédié dès que le graphe
réinstallé sur Linux AMD64 passe `npm ls --all --offline --json` sans
exception. Conserver Chokidar 5 pour Nuxt et valider aussi les parcours
de build et de surveillance Nest/Nuxt touchés par la correction.

## Reprise après un échec PostgreSQL

Ne régénérez ni secrets ni volumes. Toute modification du lanceur, du SQL ou
des sondes invalide le reçu courant. Exécuter `node qualify.mjs receipt`,
contrôler le nouveau JSON (les six images et le SHA256 de .local/compose.env
doivent être inchangés pour cette reprise), puis sauvegarder l'ancien reçu et
approuver le nouveau dans .local/receipt.json, en UTF-8 sans BOM. Ne pas
accepter un changement de cible ou de secrets pour faire passer le reçu.

Laisser uniquement db démarré, puis lancer `node qualify.mjs db-state`.
Cette commande vérifie la cible Docker puis exécute une transaction SQL
en lecture seule. Seuls db-state et bootstrap-db ouvrent une session avec le
rôle de plateforme existant supabase_admin, par socket Unix dans db ; aucun
secret admin ni rôle élevé n’est fourni aux applications. Le bootstrap fixe
émet des marqueurs de phases expurgés et le lanceur rapporte la dernière
phase reconnue avec le SQLSTATE en cas d’échec. `NO_BOOTSTRAP_OBJECTS` signifie qu'aucun des trois rôles
dédiés ni la base applicative n'existe ; une reprise de `bootstrap-db` est
possible après approbation. `BOOTSTRAP_OBJECTS_PRESENT` est un indice
structurel, pas une preuve d'authentification : ne pas relancer le bootstrap.
`PARTIAL_OR_UNEXPECTED_BOOTSTRAP` ou tout autre échec impose une
réconciliation explicite sans reset. Le bootstrap vérifie à nouveau l'état
avant d'écrire : les rôles sont transactionnels, mais CREATE DATABASE
s'exécute après le COMMIT et peut laisser un état partiel.

L'attente bornée ne rejoue que des contrôles de disponibilité : PostgreSQL,
témoin, Auth, Storage et PostgREST. Aucune écriture de bootstrap n'est
réessayée automatiquement. `qualify` ne relance pas le navigateur ni npm ;
utiliser `runner` explicitement si la qualification runner est à renouveler.

## Lot 6C.2 — campagne Auth/session réelle

La commande ci-dessous est une **exécution**, pas un préflight seul. Lancer
exclusivement depuis le compte Windows propriétaire lorsque la pile dédiée
6C.1 est déjà démarrée et attestable :

    node auth-local/run.mjs --run-local-auth

Le lanceur ne démarre pas Docker, ne publie aucun port et ne télécharge ni
image ni package. Il vérifie l'attestation avant tout accès applicatif, utilise
les IDs DB/runner vérifiés et exporte les sources de HEAD dans un répertoire
temporaire du runner sans .env ni dépendances Windows, avec le fichier
`data/city-map-tiers.json` requis par l'API. Il refuse des sources
applicatives modifiées, un verrou résiduel, une base applicative non vierge ou
des comptes/sessions Auth préexistants. Le rôle temporaire sans privilège
global utilise uniquement le propriétaire de tripdex_auth_storage ; les
applications ne reçoivent jamais son secret. Le schéma applicatif complet est
initialisé puis conservé ; ne pas relancer ce lanceur sur un schéma déjà
initialisé, même après un succès.

Node test exerce les vraies réponses Nest et Auth. Playwright exécute les
scénarios navigateur comme pwuser dans le runner, sans export de cookies,
screenshots, vidéos ni traces. Un jeton signé par une clé indépendante teste
le rejet cryptographique sans ajouter une deuxième instance GoTrue. Le
nettoyage utilise les seules identités/fichiers de cet essai ; il n'efface
ni le schéma ni un volume. La sortie ne contient que les statuts, codes
d'étapes et preuves de nettoyage. Un échec après écriture avec intégrité non
prouvée conserve .local/auth-local.lock. Ne pas supprimer le verrou, la base
ou les volumes pour reprendre : vérifier et réconcilier d'abord l'état réel.
Un échec de campagne inclut aussi `campaignFailure` : étape, commande autorisée,
code de sortie/signal et seuls codes diagnostiques reconnus (TypeScript,
Prisma, Node ou SQLSTATE). Le stdout/stderr brut n'est jamais relayé. La phase
finale du lanceur (par exemple `CLEANUP_PROOF`) reste distincte de
`campaignPhase` et de `campaignFailure.phase` ; ne pas confondre l'échec
initial avec l'échec secondaire de preuve de nettoyage. Le résultat final
conserve la phase de l'échec initial et indique séparément `cleanupProof`.
`cleanupFailure` identifie un prérequis manquant ou un échec de nettoyage.
Pour `ENOENT`, `missingPaths` peut contenir des chemins relatifs expurgés
du workspace ou des dépendances installées. Les chemins externes, les fichiers
d'environnement et les sorties brutes sont exclus.

### Qualification isolée de Nuxt

    node auth-local/qualify-web-build.mjs --build-web-only

Cette commande atteste le runner et utilise la même archive HEAD et le même
build Nuxt que la campagne. L'archive conserve les manifestes et le lockfile
racine, les sources et configurations de `apps/api` et `apps/web`, les
ressources publiques Web et `data/city-map-tiers.json` pour NestJS. Dans le
workspace Web, `node_modules` est un répertoire local. Les dépendances
installées restent liées à `/suite` en lecture seule et Nuxt peut créer son
cache local sous `apps/web/node_modules/.cache`.

La qualification lance uniquement le build Nuxt en mode npm hors ligne et
vérifie la présence de `apps/web/.output/server/index.mjs`. Elle ne lance ni
NestJS, ni Prisma, ni les scénarios Auth. Elle laisse le verrou de
réconciliation en place.

### Reprise des seuls scénarios navigateur

Après un échec navigateur avec nettoyage confirmé, depuis ce dossier :

    node auth-local/run.mjs --resume-browser

Le lanceur atteste la pile et acquiert le verrou. Il archive un SHA HEAD résolu
une seule fois et le publie sous `sourceRevision`. Dans un nouveau workspace
Linux, il refuse tout artefact préexistant et reconstruit Nest et Nuxt avec
les dépendances qualifiées en lecture seule. Aucun workspace ni binaire d'un
ancien essai n'est accepté. Prisma est vérifié en lecture seule ; la base
initialisée n'est pas réinitialisée. Seuls les deux scénarios navigateur
(changement de compte et réponse tardive) sont rejoués.

### Diagnostic et réconciliation de la cible

Depuis `infra/td2-supabase`, avec la pile dédiée déjà démarrée et le compte
Windows propriétaire :

    node auth-local/fresh-target.mjs --inspect

Cette commande atteste la pile et interroge PostgreSQL en lecture seule. Elle
utilise les mêmes contrôles que `FRESH_TARGET` en campagne. Une sortie
`BLOCKED` (code 1) détaille les invariants en échec ou les lectures non prouvées,
sans afficher les sorties SQL brutes. Le contrôle porte sur tous les
utilisateurs et sessions Auth, le propriétaire et l'accès à la base applicative,
le rôle runtime, le contrat Prisma, le marqueur et les relations applicatives
dans `public`. Un migrateur existant bloque la cible même avec `NOLOGIN`.

Si `MIGRATOR_ROLE_PRESENT` est le seul motif et que toutes les vérifications
du migrateur sont vraies, soumettre la suppression de ce rôle à approbation
explicite. Ces vérifications couvrent ses attributs, ses appartenances dans les
deux sens et comme grantor, ses objets possédés et ses dépendances cataloguées
dans tout le cluster, ses accès CONNECT aux bases ouvertes, ses réglages et ses
sessions actives. Exécuter en l'absence de campagne ou d'autre intervention
concurrente sur cette pile. Si un verrou vide existe, établir qu'il est
résiduel avant de poursuivre.

Après cette approbation uniquement :

    node auth-local/fresh-target.mjs --approve-drop-residual-role
    node auth-local/fresh-target.mjs --require-fresh

Le premier appel reprend l'attestation et les contrôles, puis exécute seulement
`DROP ROLE td2_auth_case_migrator` dans une transaction qui revalide les
invariants applicatifs et ceux du rôle. Il relit ensuite la cible complète.
Un verrou résiduel existant reste en place. Lorsque l'appel a créé son propre
verrou, il le conserve si la suppression ou sa preuve est incertaine.
Toute autre anomalie exige un diagnostic avant reprise.

Pour un échec `WEB_BUILD` après un build API déjà acquis, attendre les `PASS`
du build Nuxt isolé et de la suppression ciblée du migrateur, puis libérer
le verrou résiduel après approbation explicite :

    node auth-local/fresh-target.mjs --approve-release-reconciled-lock

Cette commande revalide tous les invariants `FRESH_TARGET` sur la pile
attestée avant de libérer le verrou identifié. Elle ne relance aucun build.

Le script historique propose deux modes indépendants :

    .\auth-local\reconcile-build-linux.ps1 -ApproveReconciliation
    .\auth-local\reconcile-build-linux.ps1 -BuildOnly

Le premier délègue à la réconciliation protégée de la cible fraîche et ne
lance pas de build. Le second diagnostique uniquement le build API historique
sous le même verrou de sérialisation ; il n'est pas une preuve de reprise
navigateur.

Le verrou de campagne enregistre la machine, le PID, l'heure de création du
processus et un nonce. Le PID seul ne permet pas de reconnaître le propriétaire.
Les reprises et les libérations se sérialisent avec le répertoire
`.local/auth-local.lock.gate`. Une identité absente, ambiguë, active, un verrou
historique vide ou un gate résiduel bloquent toute libération automatique ;
ne pas les supprimer pour forcer le rejeu. Le PASS de campagne nécessite à la
fois `runnerExit: 0`, un rapport complet et le nettoyage prouvé.

### 6C.3 — Couvertures de voyage (Storage réel)

Depuis ce dossier, avec la pile 6C.1 démarrée et attestable, et le contrat Prisma déjà initialisé par 6C.2 :

```powershell
node .\auth-local\run.mjs --run-local-storage
```

Cette commande vérifie la cible et le contrat existant sans réinitialiser Prisma. Elle ne rejoue pas les scénarios 6C.2. Elle lance NestJS dans le runner confiné avec deux comptes synthétiques et un voyage distinct par scénario. Le rapport expurgé exige la preuve d'absence des fixtures SQL et Auth et le contrôle de tous les préfixes Storage de la campagne après nettoyage. En cas d'intégrité inconnue, le verrou de réconciliation est conservé : ne pas le supprimer pour relancer.

### 6C.4 — Confidentialité et révocation réelles

Depuis ce dossier, avec la pile 6C.1 démarrée et attestable et le contrat Prisma déjà initialisé :
```powershell
node .\auth-local\run.mjs --run-local-privacy
```

La campagne lance NestJS et utilise deux comptes Auth synthétiques, des voyages distincts et des concours dédiés. Elle n'exécute pas les scénarios acquis des autres lots. Les mutations de profil, d'amitié et de blocage passent par Nest ; faute de mutation HTTP de visibilité du voyage, le harnais change uniquement les voyages de test en SQL. L'URL du scénario d'expiration est émise au début ; les autres scénarios s'exécutent pendant le TTL réel de 900 secondes. Aucun jeton ni URL ne figure dans le rapport. Le nettoyage vérifie les objets Storage, les lignes SQL et les identités Auth de cette campagne. Conserver le verrou si le rapport indique que la réconciliation est requise.

Après un arrêt en `TEST_PRIVILEGES` avec un verrou de réconciliation, utiliser
`node .\auth-local\reconcile-privacy-preflight.mjs --verify-only`. Ce mode ne
modifie rien et exige le contrat Prisma initialisé, le migrateur retiré, les
privilèges de départ et l'absence de résidus Auth, SQL et Storage. Uniquement
après `PASS`, en l'absence de campagne en cours et après approbation explicite,
réexécuter la même vérification avec `--approve-release-empty-lock` pour
libérer le verrou local identifié (le nom du drapeau est historique). Ne pas utiliser la réconciliation de base vierge.

Après réconciliation, lancer `node .\auth-local\run.mjs --check-local-privacy-privileges`
avant la campagne complète. Ce mode exerce le même octroi et la même lecture
des droits runtime, puis vérifie la restitution de la référence et l'absence
de résidus. Il ne lance pas Nest, ne crée aucune fixture et ne rejoue aucun
scénario Auth, Storage ou Privacy. Exiger `TEST_PRIVILEGES: PASS` dans les
scénarios et `cleanupProof: PASS`. En cas de résidu, conserver le verrou.

Pour reprendre uniquement les deux diagnostics 6C.4, exécuter
`node .\auth-local\run.mjs --diagnose-local-privacy` depuis ce dossier. Le mode
conserve le TTL de 900 secondes et n'exécute pas les autres scénarios. Le rapport
distingue l'agrégat réellement exposé des populations SQL publique et historique ;
le total historique reste stable lors d'une révocation, mais le voyage disparaît
de la liste publique conformément au contrat communautaire. Les
mesures Storage ne contiennent ni URL, ni jeton, ni corps de réponse brut.

### Revalidation ciblée après la revue 6C.5

Les 8 scénarios HTTP Auth et 18 Storage n'enregistraient pas un PASS avant
un teardown local restant ; leur preuve fonctionnelle et leurs nettoyages
acquis sont conservés. Le scénario d'expiration est également conservé : sa
préparation et le retrait de visibilité précèdent la lecture finale, et son PASS
a été attesté après le motif d'expiration et le nettoyage de campagne.

Rejouer les 2 scénarios navigateur sur reconstruction propre, puis les 17 cas
Privacy dont le PASS précédait le teardown local, dont le refus de vote avec
son nouveau témoin positif :

    node auth-local/run.mjs --resume-browser
    node auth-local/run.mjs --revalidate-local-privacy

Vérifier le SHA `sourceRevision`, `runnerExit: 0`, les résultats nominatifs et
`cleanupProof: PASS`. Le test de 900 secondes n'est pas inclus dans ce rejeu.
Le nettoyage Storage prouve l'absence des objets par préfixe dans l'API,
pas l'absence physique de blobs orphelins. Les agrégats historiques exacts
conservent le risque d'inférence documenté pour les petites cohortes.
