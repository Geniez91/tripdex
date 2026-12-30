# Collections personnelles du Dex — TD-25

Dans **Ma carte → Dex → Mes collections**, tout compte peut créer, renommer et
supprimer ses collections, et ajouter ou retirer des lieux du catalogue
canonique. Ajouter un lieu, même non visité, ne l'ajoute pas au carnet.

## API privée

Toutes les routes ci-dessous sont sous `/me/dex/personal-collections`,
nécessitent une session et répondent avec `Cache-Control: private, no-store`
en cas de succès. Le propriétaire est déduit de la session ; il n'est pas
fourni par le client.

| Méthode et suffixe | Entrée | Succès |
|---|---|---|
| GET | `offset` entier non négatif, 0 par défaut | 200, `{ collections, nextOffset }`, 25 résumés maximum ; `nextOffset` vaut `null` en fin de liste |
| GET `/places` | `q`, 2 à 100 caractères après trim | 200, `{ places }`, 25 résultats maximum ; recherche littérale dans le nom des lieux canoniques |
| POST | `{ name }` | 201, résumé de la collection vide |
| GET `/:id` | Identifiant UUID | 200, résumé et `members` |
| PATCH `/:id` | `{ name }` | 200, résumé renommé |
| PUT `/:id/places/:placeId` | Identifiants UUID | 204, ajout idempotent |
| DELETE `/:id/places/:placeId` | Identifiants UUID | 204, retrait idempotent d'une appartenance |
| DELETE `/:id` | Identifiant UUID | 204, suppression de la collection et de ses appartenances |

`name` est une chaîne de 1 à 100 caractères après trim. Un résumé contient
`id`, `name`, `visitedCount`, `totalCount` et `completed`. Un lieu contient
`placeId`, `name`, `country`, `countryIso2` et `city` (chaîne ou `null`).
Un membre contient en plus `visited` (booléen).

Une entrée invalide reçoit 400, une session absente ou invalide 401. Une
collection inexistante ou appartenant à un autre compte reçoit le même 404 ;
l'ajout d'un lieu absent du catalogue reçoit également 404. La recherche ne
retourne aucune donnée de visite. Elle n'appelle aucun fournisseur externe et
ne matérialise aucun lieu.

## Progression

Un membre est visité si le propriétaire possède au moins un `TripPlace` pour
ce même lieu sur un voyage dont le premier jour UTC est aujourd'hui ou passé.
La visibilité du voyage ne change pas le résultat pour le propriétaire. Une
revisite ne compte pas deux fois ; une collection vide n'est pas complète.
La progression est lue depuis le carnet, sans compteur stocké : supprimer le
dernier fait éligible retire la visite au prochain calcul.

Les collections personnelles n'alimentent ni les jalons des collections
officielles, ni les succès, ni les vues publiques. La migration ajoute deux
tables privées sans modifier les voyages ou les collections officielles.
