# Tripdex — Product Requirements Document

**Version 0.1 — 4 décembre 2026 — Consolidation Product Discovery**

Statut : périmètre et décisions validés en conversation ; exigences détaillées, audit, priorisation et implementation à affiner. Aucun ticket Jira créé par ce document.

## 1. Vision et objectifs

Tripdex est une application web de voyage gratuite, associant atlas personnel, collections Dex, carnet, planification, budget, communauté et assistant IA. Le carnet enregistre les expériences effectivement vécues ; les projets de voyage représentent des intentions. La progression, les revisites et les collections découlent des visites enregistrées. L’identité Explorer et une interface accessible et responsive constituent le socle UX.

Objectifs : rendre les découvertes visibles et motivantes ; préparer les voyages ; conserver les souvenirs ; partager volontairement les expériences ; faciliter l'exploration via un assistant contrôlé. Public visé (hypothèse à affiner) : voyageurs individuels et groupes de proches, amateurs de collections et de progression. Aucun abonnement, publicité ou fonctionnalité payante n'est prévu dans ce périmètre.

## 2. Statut de référence

92 idées retenues, dont certaines sont des capacités techniques ou exigences transversales, et 97 décisions validées. Les identifiants sont des références produit, pas des clés Jira. Les associations idée/décision sont une proposition de traçabilité, non un nouveau choix métier. Les formulations sont consolidées et paraphrasées à partir des échanges de Product Discovery ; pour les quatre premières sessions, la synthèse de contexte disponible a servi de référence. Aucun audit actualisé du code n’a été réalisé ici.

| Domaine | Idées | Décisions |
|---|---:|---:|
| Dex | 9 | 6 |
| Planning | 12 | 10 |
| Budget | 7 | 11 |
| Social | 19 | 18 |
| Souvenirs | 9 | 16 |
| IA | 15 | 16 |
| UX/UI | 21 | 20 |
| Total | 92 | 97 |

## 3. Principes et parcours de référence

- Avant le voyage : projet → scénarios → itinéraire → budget facultatif → checklist ; la collaboration est réservée aux comptes Tripdex.
- Pendant le voyage : confirmer une visite réelle → carnet et progression ; proposer l'ajout au journal et le coût réel sans les imposer.
- Après le voyage : album, journal, bilan automatique, chronologie, revisites et classements ; partage volontaire selon les droits.
- Exploration : atlas, collections, wishlist et recherche ; l'assistant IA ne reçoit que les données personnelles sélectionnées.
- Aucun contenu social ni résultat de recherche ne doit contourner les permissions. La confidentialité des données est un invariant technique proposé pour tous les modules.

## 4. Catalogue exhaustif des idées

*Les liens vers les décisions sont indicatifs et non exclusifs ; les décisions transversales s'appliquent aussi aux autres fonctions concernées. L'absence de lien n'indique pas une absence d'exigences.*

## Dex et collections

| ID | Idée retenue | Périmètre | Décisions directement liées* |
|---|---|---|---|
| DEX-01 | Collections officielles étendues | Monuments, musées, nature, UNESCO et gastronomie. | DEC-005 |
| DEX-02 | Collections personnalisées | Créer et gérer ses propres collections. | DEC-001, DEC-002 |
| DEX-03 | Collections communautaires | Publier et suivre des collections partagées. | DEC-003 |
| DEX-04 | Collections collaboratives | Construire une progression collective. | DEC-004 |
| DEX-05 | Fiches de lieux enrichies | Photos, avis, dates et historique des visites. | DEC-035 |
| DEX-06 | Cartes des collections | Visualiser les éléments visités et manquants. | DEC-002 |
| DEX-07 | Recommandations Dex | Identifier les éléments manquants à destination. | À affiner |
| DEX-08 | Rareté communautaire | Mesurer la rareté des lieux visités dans la communauté. | À affiner |
| DEX-09 | Tripdex Wrapped | Rétrospective annuelle de la progression. | DEC-006 |

## Planification

| ID | Idée retenue | Périmètre | Décisions directement liées* |
|---|---|---|---|
| PLAN-01 | Projets de voyage | Créer et gérer des projets avec ou sans dates. | DEC-007 |
| PLAN-02 | Itinéraire quotidien | Organiser et réordonner les activités par journée. | DEC-008 |
| PLAN-03 | Carte du planning | Visualiser les activités prévues géographiquement. | À affiner |
| PLAN-04 | Voyages collaboratifs | Organiser un voyage entre utilisateurs, propositions et votes. | DEC-010, DEC-011 |
| PLAN-05 | Comparaison des scénarios | Comparer des variantes du même projet. | DEC-012 |
| PLAN-06 | Checklist | Suivre les préparatifs communs. | DEC-016 |
| PLAN-07 | Intégration Dex | Identifier les découvertes possibles dans les collections. | À affiner |
| PLAN-08 | Transformation en carnet | Confirmer les activités réalisées pour alimenter les visites. | DEC-009, DEC-023 |
| PLAN-09 | Modèles réutilisables | Réutiliser des structures de voyage. | À affiner |
| PLAN-10 | Itinéraires communautaires | Publier et copier des itinéraires. | DEC-013, DEC-015 |
| PLAN-11 | Export PDF et calendrier | Exporter le programme et ses événements. | À affiner |
| PLAN-12 | Optimisation des trajets | Proposer une organisation plus efficace, sans application automatique. | DEC-014 |

## Budget

| ID | Idée retenue | Périmètre | Décisions directement liées* |
|---|---|---|---|
| BUD-01 | Tableau de bord financier | Visualiser les montants et leur répartition. | DEC-018, DEC-019, DEC-024, DEC-025 |
| BUD-02 | Simulateur détaillé | Estimer selon durée, personnes et catégories. | DEC-017 |
| BUD-03 | Prévisionnel et réel | Comparer budget initial, actualisé et dépenses. | DEC-021 |
| BUD-04 | Saisie des dépenses | Enregistrer les coûts réels personnels et communs. | DEC-019, DEC-020, DEC-023 |
| BUD-05 | Projections et alertes | Estimer le reste à dépenser et signaler les dépassements. | DEC-026 |
| BUD-06 | Intégration planning | Prendre en compte les coûts des activités sans duplication. | DEC-022 |
| BUD-07 | Historique financier | Analyser les coûts par destination, année et catégorie. | DEC-027 |

## Communauté et social

| ID | Idée retenue | Périmètre | Décisions directement liées* |
|---|---|---|---|
| SOC-01 | Fil enrichi | Voyages, achievements, collections, itinéraires et filtres. | DEC-028 |
| SOC-02 | Réactions | Réagir à une publication. | DEC-029 |
| SOC-03 | Commentaires | Commentaires simples sur les publications accessibles. | DEC-030, DEC-031 |
| SOC-04 | Profils personnalisables | Épingler voyages, photos, collections et achievements. | À affiner |
| SOC-05 | Comparaisons entre amis | Comparer les découvertes et progressions. | À affiner |
| SOC-06 | Groupes | Créer des communautés par destination ou intérêt. | DEC-033, DEC-034 |
| SOC-07 | Questions et conseils | Échanger sur les fiches de destination. | À affiner |
| SOC-08 | Avis et recommandations | Partager les expériences des lieux visités. | DEC-035 |
| SOC-09 | Messagerie privée | Conversations individuelles et partage de références. | DEC-036, DEC-037 |
| SOC-10 | Défis collectifs | Participer à des objectifs communs. | DEC-038 |
| SOC-11 | Classements | Comparer les progressions des participants volontaires. | DEC-039, DEC-040 |
| SOC-12 | Concours photo enrichis | Thèmes, catégories, galeries et récompenses. | DEC-041 |
| SOC-13 | Notifications | Centre de notifications internes. | DEC-042 |
| SOC-14 | Carte communautaire enrichie | Visualiser les tendances et découvertes accessibles. | À affiner |
| SOC-15 | Publications enregistrées | Retrouver les contenus sauvegardés. | À affiner |
| SOC-16 | Suivi de carnets publics | Suivre les carnets publics d'autres voyageurs. | DEC-032 |
| SOC-17 | Carte partagée entre amis | Comparer les lieux visités par des amis sélectionnés. | DEC-044 |
| SOC-18 | Annuaire | Découvrir les profils publics. | DEC-043 |
| SOC-19 | Questions et sondages | Créer des échanges et votes communautaires. | DEC-045 |

## Carnet et souvenirs

| ID | Idée retenue | Périmètre | Décisions directement liées* |
|---|---|---|---|
| MEM-01 | Journal quotidien | Raconter ses expériences jour par jour. | DEC-046, DEC-047, DEC-048, DEC-049 |
| MEM-02 | Album photo | Organiser les photos dans un album par voyage. | DEC-049, DEC-050 |
| MEM-03 | Album collaboratif | Réunir les contributions des participants. | DEC-051, DEC-052 |
| MEM-04 | Chronologie personnelle | Retracer automatiquement son histoire de voyageur. | DEC-053 |
| MEM-05 | Souvenirs favoris | Retrouver ses photographies favorites. | DEC-054 |
| MEM-06 | Souvenirs anniversaires | Redécouvrir les voyages à leur date anniversaire. | DEC-055, DEC-056 |
| MEM-07 | Bilan individuel | Résumer automatiquement chaque voyage terminé. | DEC-057, DEC-061 |
| MEM-08 | Comparaison des revisites | Comparer deux voyages dans une même destination. | DEC-058 |
| MEM-09 | Classements personnels | Classer ses voyages et lieux visités. | DEC-059, DEC-060, DEC-061 |

## Intelligence artificielle

| ID | Idée retenue | Périmètre | Décisions directement liées* |
|---|---|---|---|
| AI-01 | Assistant personnel | Chat dédié à Tripdex AI. | DEC-082, DEC-083, DEC-089, DEC-096, DEC-097 |
| AI-02 | Génération d'itinéraires | Produire un brouillon structuré modifiable. | DEC-085 |
| AI-03 | Recommandations de destinations | Privilégier les destinations jamais visitées. | DEC-086, DEC-087 |
| AI-04 | Assistant Dex | Suggérer des découvertes utiles aux collections. | À affiner |
| AI-05 | Analyse des plannings | Détecter les contraintes et suggérer des améliorations sur demande. | DEC-088 |
| AI-06 | Assistant budgétaire | Expliquer les écarts et suggérer des alternatives. | À affiner |
| AI-07 | Interrogation des données | Répondre à partir des données personnelles sélectionnées. | DEC-084 |
| AI-08 | Assistant de découverte | Explorer les lieux et expliquer les suggestions. | DEC-086 |
| AI-09 | Bilans narratifs | Résumer les expériences réelles avec activation volontaire. | DEC-092 |
| AI-10 | Wrapped enrichi | Enrichir la rétrospective annuelle sur demande. | DEC-093 |
| AI-11 | Recherche intelligente | Comprendre des requêtes en langage naturel. | À affiner |
| AI-12 | Comparaison des scénarios | Expliquer les avantages et inconvénients des variantes. | À affiner |
| AI-13 | Création assistée de collections | Générer une collection modifiable ; persistance à clarifier. | DEC-090 |
| AI-14 | Architecture multi-agents | Expérimenter des agents spécialisés sélectionnés automatiquement. | DEC-094, DEC-095 |
| AI-15 | Tool Calling | Interroger les services métier par des outils contrôlés en lecture seule. | DEC-084, DEC-089, DEC-091, DEC-095 |

## UX/UI

| ID | Idée retenue | Périmètre | Décisions directement liées* |
|---|---|---|---|
| UX-01 | Navigation | Menu latéral permanent sur desktop et hamburger sur mobile. | DEC-062, DEC-063 |
| UX-02 | Tableau de bord adaptatif | Adapter l’accueil à la situation du voyageur. | DEC-066 |
| UX-03 | Identité visuelle | Harmoniser les interfaces selon Explorer. | DEC-064 |
| UX-04 | Thèmes | Clair, sombre et automatique. | DEC-065 |
| UX-05 | Expérience mobile | Optimiser l’interface web responsive. | DEC-063 |
| UX-06 | Actions rapides | Centraliser les raccourcis sur le tableau de bord. | DEC-069 |
| UX-07 | Animations et gamification | Valoriser les découvertes et succès. | DEC-070 |
| UX-08 | Onboarding | Parcours obligatoire à la première connexion. | DEC-071 |
| UX-09 | Design System | Mutualiser les composants et conventions. | DEC-081 |
| UX-10 | Accessibilité | Viser WCAG 2.2 AA. | DEC-079 |
| UX-11 | Recherche globale | Rechercher tous les contenus accessibles. | DEC-073 |
| UX-12 | Palette de commandes | Accéder aux pages et actions par raccourci clavier. | DEC-075 |
| UX-13 | Tableau de bord personnalisable | Activer, masquer et réorganiser les widgets. | DEC-067, DEC-068 |
| UX-14 | Filtres avancés | Affiner les résultats, conserver les filtres durant la session. | DEC-074 |
| UX-15 | Comparaison visuelle | Présenter les voyages ou collections côte à côte. | À affiner |
| UX-16 | Tutoriels contextuels | Expliquer les fonctions lors de la première utilisation. | DEC-072 |
| UX-17 | États vides et erreurs | Accompagner l’utilisateur selon l’état de l’interface. | À affiner |
| UX-18 | Atlas immersif | Agrandir la carte par défaut. | DEC-076 |
| UX-19 | Préférences d’affichage | Personnaliser densité et taille des cartes. | DEC-068, DEC-077 |
| UX-20 | Centre de confidentialité | Gérer les paramètres globaux et chaque voyage. | DEC-078 |
| UX-21 | Performances | Optimiser à la fin de chaque version majeure. | DEC-080 |

## 5. Registre des 97 décisions validées

## Dex et collections

| ID | Idées liées* | Décision validée |
|---|---|---|
| DEC-001 | DEX-02 | Collections personnalisées accessibles à tous. |
| DEC-002 | DEX-02, DEX-06 | Validation des visites automatique à partir du carnet. |
| DEC-003 | DEX-03 | Souscription aux collections communautaires, sans duplication. |
| DEC-004 | DEX-04 | Progression collaborative : union des visites des membres, sans modifier leurs visites personnelles. |
| DEC-005 | DEX-01 | Collections officielles créées par Tripdex ou proposées par la communauté puis validées. |
| DEC-006 | DEX-09 | Wrapped uniquement en fin d’année. |

## Planification

| ID | Idées liées* | Décision validée |
|---|---|---|
| DEC-007 | PLAN-01 | Projet possible sans dates. |
| DEC-008 | PLAN-02 | Horaire des activités facultatif. |
| DEC-009 | PLAN-08 | Confirmation d’une activité pendant le voyage alimente le carnet. |
| DEC-010 | PLAN-04 | Collaboration réservée aux utilisateurs Tripdex. |
| DEC-011 | PLAN-04 | Contributeurs autorisés à ajouter directement des activités. |
| DEC-012 | PLAN-05 | Scénarios non retenus archivés. |
| DEC-013 | PLAN-10 | Itinéraire communautaire copié dans une version personnelle modifiable. |
| DEC-014 | PLAN-12 | Optimisation soumise à acceptation manuelle. |
| DEC-015 | PLAN-10 | Tous les utilisateurs peuvent publier des itinéraires publics. |
| DEC-016 | PLAN-06 | Checklist commune uniquement. |

## Budget

| ID | Idées liées* | Décision validée |
|---|---|---|
| DEC-017 | BUD-02 | Budget détaillé par catégorie uniquement. |
| DEC-018 | BUD-01 | Budget entièrement facultatif. |
| DEC-019 | BUD-01, BUD-04 | Budgets communs et personnels. |
| DEC-020 | BUD-04 | Seul l’organisateur enregistre les dépenses communes. |
| DEC-021 | BUD-03 | Conserver le budget initial et le budget actualisé. |
| DEC-022 | BUD-06 | Inclure automatiquement les coûts prévus des activités sans duplication. |
| DEC-023 | BUD-04, PLAN-08 | Proposer facultativement le coût réel lors de la confirmation d’une visite. |
| DEC-024 | BUD-01 | Utiliser uniquement la devise du compte utilisateur. |
| DEC-025 | BUD-01 | Visibilité financière identique à celle du voyage. |
| DEC-026 | BUD-05 | Alerter sur le risque de dépassement et le dépassement réel. |
| DEC-027 | BUD-07 | Ajouter un budget à un ancien voyage à tout moment depuis le carnet. |

## Communauté et social

| ID | Idées liées* | Décision validée |
|---|---|---|
| DEC-028 | SOC-01 | Publication des nouveaux voyages et achievements uniquement après confirmation manuelle. |
| DEC-029 | SOC-02 | Une seule réaction par utilisateur et publication, modifiable. |
| DEC-030 | SOC-03 | Tous les utilisateurs ayant accès à une publication peuvent commenter. |
| DEC-031 | SOC-03 | Commentaires simples, sans réponses imbriquées. |
| DEC-032 | SOC-16 | Suivi libre des carnets publics sans approbation. |
| DEC-033 | SOC-06 | Tous les utilisateurs peuvent créer des groupes. |
| DEC-034 | SOC-06 | Groupes publics ou privés. |
| DEC-035 | SOC-08, DEX-05 | Seuls les voyageurs ayant enregistré une visite peuvent donner un avis sur le lieu. |
| DEC-036 | SOC-09 | Tous les utilisateurs peuvent envoyer des messages privés, sous réserve des blocages. |
| DEC-037 | SOC-09 | Conversations individuelles uniquement. |
| DEC-038 | SOC-10 | Inscription volontaire aux défis. |
| DEC-039 | SOC-11 | Classements entre amis, groupes et monde. |
| DEC-040 | SOC-11 | Participation aux classements volontaire. |
| DEC-041 | SOC-12 | Tous les utilisateurs peuvent organiser des concours photo. |
| DEC-042 | SOC-13 | Notifications internes uniquement. |
| DEC-043 | SOC-18 | Tous les profils publics figurent dans l’annuaire. |
| DEC-044 | SOC-17 | Sélection libre des amis pour la carte commune, selon la visibilité. |
| DEC-045 | SOC-19 | Votes des sondages visibles aux participants. |

## Carnet et souvenirs

| ID | Idées liées* | Décision validée |
|---|---|---|
| DEC-046 | MEM-01 | Journées créées automatiquement, ajout et modification possibles. |
| DEC-047 | MEM-01 | Une seule entrée quotidienne. |
| DEC-048 | MEM-01 | Proposer l’ajout des activités réalisées sans l’imposer. |
| DEC-049 | MEM-01, MEM-02 | Visibilité du journal et des albums personnels configurable indépendamment du voyage. |
| DEC-050 | MEM-02 | Un seul album par voyage. |
| DEC-051 | MEM-03 | Tous les participants peuvent contribuer à l’album collaboratif. |
| DEC-052 | MEM-03 | Retrait automatique des photos du participant qui quitte le voyage de l’album commun. |
| DEC-053 | MEM-04 | Chronologie générée automatiquement à partir des données du compte. |
| DEC-054 | MEM-05 | Souvenirs favoris : photographies uniquement. |
| DEC-055 | MEM-06 | Souvenirs anniversaires sur le tableau de bord et dans les notifications internes. |
| DEC-056 | MEM-06 | Souvenirs anniversaires toujours actifs. |
| DEC-057 | MEM-07 | Bilan généré automatiquement quand le voyage est terminé. |
| DEC-058 | MEM-08 | Comparer deux voyages maximum simultanément. |
| DEC-059 | MEM-09 | Classements automatiques et manuels. |
| DEC-060 | MEM-09 | Classements de voyages et lieux visités. |
| DEC-061 | MEM-07, MEM-09 | Partage communautaire volontaire des bilans et classements. |

## UX/UI

| ID | Idées liées* | Décision validée |
|---|---|---|
| DEC-062 | UX-01 | Menu latéral permanent sur desktop. |
| DEC-063 | UX-01, UX-05 | Menu hamburger sur mobile. |
| DEC-064 | UX-03 | Direction Explorer : vert, nature et aventure. |
| DEC-065 | UX-04 | Thèmes clair, sombre et automatique au choix. |
| DEC-066 | UX-02 | Adaptation automatique du tableau de bord avec changement manuel possible. |
| DEC-067 | UX-13 | Activer, masquer et réorganiser les widgets. |
| DEC-068 | UX-19, UX-13 | Préférences d’interface conservées dans le compte et synchronisées entre appareils. |
| DEC-069 | UX-06 | Actions rapides uniquement depuis le tableau de bord. |
| DEC-070 | UX-07 | Animations systématiques avec respect de la réduction des mouvements. |
| DEC-071 | UX-08 | Onboarding obligatoire à la première connexion. |
| DEC-072 | UX-16 | Tutoriels automatiques lors de la première utilisation. |
| DEC-073 | UX-11 | Tous les contenus accessibles selon les permissions sont recherchables. |
| DEC-074 | UX-14 | Filtres conservés pendant la session. |
| DEC-075 | UX-12 | Palette accessible uniquement par raccourci clavier. |
| DEC-076 | UX-18 | Mode atlas immersif par défaut. |
| DEC-077 | UX-19 | Préférences de densité et taille des cartes. |
| DEC-078 | UX-20 | Centre de confidentialité : paramètres globaux et chaque voyage. |
| DEC-079 | UX-10 | Objectif WCAG 2.2 niveau AA. |
| DEC-080 | UX-21 | Optimisations des performances à la fin de chaque version majeure. |
| DEC-081 | UX-09 | Refonte progressive module par module. |

## Intelligence artificielle

| ID | Idées liées* | Décision validée |
|---|---|---|
| DEC-082 | AI-01 | Page de chat dédiée uniquement. |
| DEC-083 | AI-01 | Conservation de l’historique au choix de l’utilisateur. |
| DEC-084 | AI-07, AI-15 | Accès aux données personnelles uniquement après sélection manuelle par l’utilisateur. |
| DEC-085 | AI-02 | Création automatique d’un brouillon d’itinéraire modifiable. |
| DEC-086 | AI-03, AI-08 | Catalogue Tripdex et suggestions externes clairement identifiées. |
| DEC-087 | AI-03 | Privilégier les destinations jamais visitées. |
| DEC-088 | AI-05 | Analyse du planning uniquement sur demande. |
| DEC-089 | AI-01, AI-15 | Afficher systématiquement les sources internes et externes disponibles. |
| DEC-090 | AI-13 | Création automatique d’une collection modifiable. |
| DEC-091 | AI-15 | Assistant limité à la lecture et aux suggestions. |
| DEC-092 | AI-09 | Résumés IA générés automatiquement si l’utilisateur active l’option. |
| DEC-093 | AI-10 | Wrapped enrichi uniquement sur demande. |
| DEC-094 | AI-14 | Orchestrateur sélectionne automatiquement les agents nécessaires. |
| DEC-095 | AI-14, AI-15 | Un seul fournisseur IA dans un premier temps. |
| DEC-096 | AI-01 | Quota de requêtes par utilisateur. |
| DEC-097 | AI-01 | Si informations insuffisantes, identifier les manques et demander des précisions. |

## 6. Exigences transversales et critères de vérification proposés

Ces critères constituent une base de refinement, pas des décisions supplémentaires validées ni une affirmation de conformité actuelle.

| Domaine | Vérification proposée |
|---|---|
| Faits de voyage | Une activité prévue ne compte pas comme visite ; confirmation idempotente ; suppression ou correction répercutée dans les projections. |
| Dex | Une visite peut enrichir plusieurs collections sans créer de visite en double ; union collaborative sans mutation des historiques personnels. |
| Planning | Projet sans dates accepté ; scénarios archivés retrouvables ; optimisation non appliquée sans accord. |
| Budget | Distinguer estimation initiale, actualisée et réel ; absence de double comptage ; ne pas agréger des devises incompatibles. |
| Social | Vérifier propriétaire, ami, non-ami, blocages dans les deux sens, membres et non-membres ; commentaires et votes conformes aux droits. |
| Médias | Retrait des contributions au départ ; contrôle d'accès aux fichiers, miniatures et liens ; conservation des originaux à confirmer. |
| IA | Aucun outil métier en écriture ; sélection des données contrôlée côté serveur ; citations disponibles ; abstention si données insuffisantes ; validation des sorties et quotas. |
| UX | Navigation clavier, focus, contrastes, alternatives aux cartes et graphiques, réduction des mouvements ; objectif WCAG 2.2 AA non certifié. |
| Performance | Mesures de référence puis campagne de fin de version majeure ; pagination, chargement progressif et médias optimisés à étudier. |
| Tests | Tests unitaires, intégration, E2E et QA visuelle adaptés au risque ; vérification indépendante avant clôture. |

## 7. Dépendances et regroupements proposés

| Chantier | Prérequis / mutualisation |
|---|---|
| DEX-05 / SOC-08 | Un seul modèle d'avis et de visite éligible. |
| DEX-07 / PLAN-07 / AI-04 | Moteur commun de suggestions Dex ; l'IA explique les résultats. |
| PLAN-08 / MEM-01 / BUD-04 | Confirmation de visite commune ; journal et coût réel facultatifs. |
| PLAN-04 / MEM-03 | Permissions de collaboration et cycle de départ d'un participant. |
| PLAN-02 / BUD-06 | Coûts prévus liés aux activités, sans duplication. |
| SOC-01 / SOC-02 / SOC-03 / SOC-13 / SOC-15 | Infrastructure de publication, réactions, commentaires, notifications et sauvegardes. |
| MEM-07 / AI-09 / DEX-09 / AI-10 | Statistiques déterministes distinctes des enrichissements narratifs. |
| UX-11 / UX-12 / AI-11 | Recherche classique et commandes avant enrichissement intelligent ; contrôle des accès partagé. |
| UX-02 / UX-13 / UX-19 | Tableau de bord et préférences synchronisées communs. |
| UX-15 / MEM-08 / SOC-05 / PLAN-05 | Composants de comparaison réutilisables, métriques propres à chaque contexte. |
| AI-15 / AI-01 / AI-14 | Outils contrôlés → assistant unique → expérimentation multi-agents. |

## 8. Points ouverts à arbitrer avant développement

| ID | Décisions concernées | Question / proposition non validée |
|---|---|---|
| OPEN-01 | DEC-085, 090, 091 | Générer automatiquement une proposition modifiable sans écrire dans les entités métier ; confirmer si un brouillon persisté est autorisé et par quel service. |
| OPEN-02 | DEC-049, 025, 078 | Définir les droits effectifs d'un journal/album plus public que le voyage parent et protéger les dépenses personnelles des participants. |
| OPEN-03 | DEC-084, 092 | Pour les résumés automatiques, définir les données sélectionnées explicitement à l'activation, la durée de l'autorisation et sa révocation. |
| OPEN-04 | DEC-024 | Devise commune en collaboration, changement de devise du compte, historique et comparabilité. |
| OPEN-05 | DEC-021, 022 | Date de gel du budget initial, traitement des activités retirées et des dépenses déjà payées. |
| OPEN-06 | DEC-052 | Conservation des fichiers personnels, retrait des références dérivées et durée résiduelle des URL signées. |
| OPEN-07 | DEC-076, 062 | Concilier atlas immersif par défaut avec menu desktop permanent. |
| OPEN-08 | DEC-055, 056, 067 | Souvenirs toujours actifs vs widget masquable ; définir déduplication et suppression des notifications obsolètes. |
| OPEN-09 | DEC-075, 079 | Palette clavier accessible sans raccourci inaccessible ou conflit navigateur ; équivalent des actions essentielles dans la navigation normale. |
| OPEN-10 | DEC-071, 072 | Champs obligatoires d'onboarding, reprise et traitement des comptes existants ; tutoriels fermables et accessibles. |
| OPEN-11 | DEC-096, 095 | Fournisseur, modèle, quota, période, comptage des appels agents et des générations automatiques ; plafond technique global proposé, pas validé. |
| OPEN-12 | DEC-083, 084, 089 | Rétention, suppression, historique temporaire, provenance des sources et absence de fuite via caches ou citations. |
| OPEN-13 | DEC-003, 004, 005 | Versionnement des collections, départ d'un membre, modération des propositions, règles de rareté et seuils d'agrégation. |
| OPEN-14 | DEC-008, 009, 046, 047, 057 | Dates absentes, fuseaux, journées du journal, état terminé et actualisation des bilans après correction. |
| OPEN-15 | DEC-034, 036, 041, 045 | Matrice des rôles de groupes, modération, signalement, confidentialité des votes et concours. |
| OPEN-16 | DEC-059, 060 | Notes manquantes, égalités, limites et ordre des classements automatiques. |
| OPEN-17 | DEC-006, 093 | Date de génération de Wrapped et disponibilité des anciennes éditions. |
| OPEN-18 | DEC-087 | Sans historique sélectionné, impossibilité de garantir qu'une destination est nouvelle ; demander les précisions nécessaires. |
| OPEN-19 | DEC-030, 035 | Avis fondés sur visite déclarée (pas de vérification indépendante) ; règles d'édition et suppression. |
| OPEN-20 | DEC-064, 081 | Palette, typographie, logo, audit des composants et stratégie exacte de migration. |

## 9. Hors périmètre de cette discovery

Les éléments suivants n'ont pas été retenus comme chantiers autonomes ; cela ne signifie pas suppression d'une fonction déjà existante. Monétisation, publicité et premium ; réservations centralisées, fonctionnement hors connexion complet, surveillance des prix, météo et import automatique de réservations ; change automatique, remboursements et partage des dépenses, justificatifs et scan IA, export budgétaire, catégories personnalisées, objectifs d'épargne ; guides communautaires, événements, scoring de compatibilité et partage externe ; carte des souvenirs, récits en chapitres, livre PDF souvenir, vidéo/audio, playlists, import multiple et organisation automatique des photos comme fonctions autonomes, humeur du jour, souvenirs gastronomiques/culturels dédiés, diaporama et recherche dédiée aux souvenirs ; traduction, résumés de discussions/avis, assistance à la rédaction et modération IA autonomes ; RAG et recherche vectorielle comme projets autonomes ; PWA, internationalisation, modes d'affichage multiples dédiés, favoris de navigation, centre d'aide et retour utilisateur. Les obligations de sécurité, protection des données et qualité ne sont pas exclues par cette liste.

## 10. Roadmap indicative (non validée)

| Phase | Objectif | Sortie attendue |
|---|---|---|
| 0 | Stabiliser l'existant | Intégration de feature/cities-country-atlas dans develop après contrôles et approbation ; audit du delta réel. |
| 1 | Fondations | Documentation technique et Swagger, conventions UX Explorer, sécurité, permissions et composants réutilisables. |
| 2 | Exploration et carnet | Consolider atlas, Dex, visites et souvenirs ; journal, album personnel, progression. |
| 3 | Planification et budget | Projets, itinéraires, scénarios, checklist et budget facultatif ; flux de confirmation. |
| 4 | Collaboration et communauté | Voyages collaboratifs, albums communs, social, notifications, groupes et défis par incréments. |
| 5 | Insights | Chronologie, bilans, revisites, classements et Wrapped ; tableaux de bord enrichis. |
| 6 | Intelligence artificielle | Outils lecture seule, chat, suggestions structurées, puis spécialisation selon évaluations. |

Accessibilité, confidentialité et tests sont transversaux. Ce découpage ne fixe ni dates ni versions publiques ni estimations d'effort. Il doit être revu après audit ; les phases peuvent être fractionnées.

## 11. Baseline technique et processus (contexte historique à revérifier)

Nuxt/Vue/TypeScript/Vuetify ; NestJS ; Prisma/PostgreSQL ; Supabase Auth et Storage ; MapLibre. Dépôt public Geniez91/tripdex ; Gitflow master/develop et branches de travail. Le dernier contexte indique que feature/cities-country-atlas a été poussé au SHA 74ead5b95cc672883062f2ded90bd698ddd66f60, sans intégration confirmée dans develop. Les fonctions existantes rapportées incluent atlas, carnet, revisites, progression, achievements, collections, social, photos et mécanismes de confidentialité. Ne pas traiter ces indications comme un audit actuel.

Jira Tripdex Engineering (TD) : l'agent jira-project-manager a été validé historiquement sur TD-1. Création du ticket de stabilisation non confirmée. Rechercher les doublons avant toute écriture ; aucune création en masse de tickets sur la seule base de ce PRD. Utiliser les identifiants produit dans les références de tickets ; différencier idée, fonctionnalité approuvée, amélioration, bug et tâche technique.

Definition of Done proposée : critères d'acceptation satisfaits, tests ciblés et de non-régression, revue indépendante, QA visuelle/permissions si applicable, documentation et changelog mis à jour, preuves Jira, validation humaine avant clôture et checkpoint Git selon autorisation. La documentation technique et Swagger doivent refléter les routes réellement implémentées ; ce PRD ne spécifie pas des endpoints fictifs.

## 12. Prochaines validations

1. Vérifier les 92 idées et 97 décisions avec le propriétaire produit.
2. Reprendre le chantier Git de stabilisation et confirmer l'état Jira.
3. Auditer le code pour classifier chaque idée : existant, partiel, absent ou transversal ; joindre les preuves (fichiers, tests, routes).
4. Résoudre les points ouverts, fusionner les chevauchements, définir les critères d'acceptation et priorités.
5. Valider une roadmap réaliste et créer uniquement les tickets approuvés via l'agent Jira.

Ce document ne constitue pas une autorisation de mutation de Jira, de push, de merge ou de modification du code.
