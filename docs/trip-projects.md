# TD-4 — Projets de voyage

Le Planificateur s’ouvre sur « Mes projets ». Chaque projet représente une intention privée de son propriétaire. Les pays sont des sélections dans le catalogue et le libellé libre peut les compléter. Le projet peut rester sans dates ou contenir des dates passées.

## API propriétaire

Les routes exigent une session authentifiée et répondent avec `Cache-Control: private, no-store`. Le serveur détermine le propriétaire depuis la session. Une session absente ou invalide reçoit `401`. Un projet indisponible pour le propriétaire reçoit `404`. Une demande invalide reçoit `400`.

| Méthode et route | Succès |
|---|---|
| `POST /me/trip-projects` | `201` avec le projet créé |
| `GET /me/trip-projects` | `200` avec un tableau des projets du propriétaire, du plus récemment modifié au plus ancien, avec départage par identifiant |
| `GET /me/trip-projects/:projectId` | `200` avec le projet |
| `PATCH /me/trip-projects/:projectId` | `200` avec le projet enregistré |
| `DELETE /me/trip-projects/:projectId` | `204` sans corps après suppression du projet et de ses sélections |

Une création peut se limiter à `{"title":"Week-end à préparer"}`. Un projet renvoie `id`, `title`, `destinationLabel`, `plannedStartDate`, `plannedEndDate`, `countryIds`, `createdAt` et `updatedAt`. À la création, les champs facultatifs textuels et les dates omis valent `null`, et les pays omis donnent `[]`.

Le titre et le libellé libre sont limités à 160 caractères après retrait des espaces de bordure. La sélection contient au plus 249 pays et la réponse restitue leurs identifiants triés.

En modification, un champ omis conserve sa valeur. `null` efface un libellé ou une date. `countryIds` remplace la sélection entière lorsqu’il est fourni et `[]` la vide. La liste accepte uniquement des identifiants distincts du catalogue. `countryIds: null`, un pays inconnu ou un doublon rendent la demande invalide. Les dates civiles suivent `YYYY-MM-DD`. Une fin exige un début et doit être égale ou postérieure à ce début. Toute modification est validée sur l’état résultant. Le projet et les pays sont enregistrés atomiquement.

## Persistance

`TripProject` porte l’intention. `TripProjectCountry` associe des pays canoniques au projet. L’ajout, la modification et la suppression d’un projet ne produisent aucun `Trip`, `TripCountry`, `TripCity` ou `TripPlace`. Le passage d’une date prévue n’a aucun effet sur le carnet, le Dex, la progression, les succès ou les projections sociales.

[Décisions produit](product-decisions.md#orientation-de-la-navigation) · [Contrat Prisma](../apps/api/src/prisma/contract.prisma)
## Planificateur (TD-30 / PLAN-02)

Le projet ouvre le planning ; ses paramètres restent accessibles depuis la page.
Les activités privées sont gérées sous `/me/trip-projects/:projectId/activities`
(GET, POST, PATCH ou DELETE sur une activité pour les deux dernières opérations).
Les mutations renvoient la liste ordonnée ; une ressource hors du périmètre du
propriétaire reçoit 404. Une activité ne crée jamais de fait de visite.

Le jour est un indice à partir de 1, indépendant des dates du projet. Les heures
locales sont facultatives et associées à un fuseau IANA par activité. Un horaire
sans fin exporte un événement ponctuel ; sans horaire, un événement journée entière.
Sans date de début, les vues restent disponibles, mais les exports attendent une
date réelle. Le lien Google Agenda prépare un événement individuel ; l’ICS
contient le planning complet et n’établit aucune synchronisation.
