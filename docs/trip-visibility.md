# TD-3 — Visibilité d’un voyage enregistré

Le détail personnel d’un voyage permet à son propriétaire de modifier le partage du voyage. Ce réglage couvre la visibilité par voyage prévue par UX-20 et DEC-078. Le réglage du profil reste dans Connexions.

## Contrat HTTP

`PATCH /me/trips/:tripId/visibility` exige une session authentifiée (`Authorization: Bearer <access-token>`). `tripId` suit la validation UUID des routes du carnet, qui accepte les versions 1 à 5. Le corps JSON contient uniquement `visibility`, obligatoire et parmi `private`, `friends` et `public`. Une valeur `null`, un champ omis ou un champ supplémentaire rend la requête invalide.

```http
PATCH /me/trips/4b649f89-6c77-43f5-b9fa-89a87151b158/visibility
Authorization: Bearer <access-token>
Content-Type: application/json

{"visibility":"friends"}
```

```http
HTTP/1.1 200 OK
Cache-Control: private, no-store
Content-Type: application/json

{"visibility":"friends"}
```

La réponse contient le choix effectivement enregistré. Réexécuter la même requête conserve le même choix. La mise à jour est limitée au voyage appartenant à l’utilisateur authentifié.

| Statut | Situation |
|---|---|
| `400` | Identifiant ou corps invalide. |
| `401` | Authentification absente ou invalide. |
| `404` | Voyage indisponible dans le périmètre propriétaire, y compris si un autre compte en est propriétaire. |

Les erreurs communes de vérification et de provisioning du compte restent celles du guard d’authentification. Le client utilise le détail propriétaire et `GET /me/profile-visibility` pour présenter l’audience. Aucun changement de schéma ni migration n’est nécessaire. [Contrôleur du carnet](../apps/api/src/trips/trips.journal.controller.ts) · [Contrôleur des relations](../apps/api/src/relationships/relationships.controller.ts) · [Erreurs Auth](../apps/api/src/auth/auth-http-error.ts)

## Choix enregistré et audience effective

- Le propriétaire conserve accès à son voyage. Pour les autres lecteurs, la visibilité du profil plafonne celle du voyage. Un voyage futur est réservé à son propriétaire jusqu’à son premier jour civil UTC.
- L’audience Amis exige une amitié acceptée. Une demande en attente n’accorde aucun accès supplémentaire. Un blocage dans un sens ou dans l’autre coupe l’accès social authentifié entre les comptes. La lecture anonyme suit sa projection publique, sans identité de lecteur.
- Le choix enregistré peut dépasser l’audience actuelle. Par exemple, un voyage réglé sur Public sous un profil privé reste réservé au propriétaire. Il peut devenir visible si le plafond du profil est relevé. Un voyage futur peut devenir visible à sa date de départ selon les règles alors applicables. L’interface montre l’audience résultante avant un élargissement immédiat.
- Avant l’envoi, l’interface actualise le plafond du profil et recalcule l’audience selon le jour civil UTC. Si l’audience proposée diffère de l’aperçu au moment du clic, elle affiche le nouvel aperçu et attend une nouvelle action d’enregistrement.
- Seule la visibilité est modifiée. Les pays, villes et lieux enregistrés, les voyages distincts, les revisites et la progression du propriétaire sont conservés.

[Règles de visibilité](../apps/api/src/privacy/social-visibility.ts) · [Persistance des voyages](../apps/api/src/trips/repositories/trip.repository.ts)

## Révocation et historique

Après l’enregistrement d’une restriction, les nouvelles lectures sociales qui évaluent les droits utilisent la nouvelle audience. Un lecteur devenu non autorisé ne reçoit plus de nouvelle URL signée via ces lectures. La restriction ne rappelle pas les données déjà reçues. Une URL signée émise auparavant peut rester utilisable jusqu’à son expiration. Le TTL de signature actuel est de **900 secondes** à compter de l’émission. Une lecture autorisée déjà en cours au moment de la modification ne constitue pas une nouvelle lecture sous le réglage restreint. [Signature Storage](../apps/api/src/trips/cover-storage.service.ts) · [Documentation des couvertures](trip-covers.md)

Pour les concours photo, les votes, soumissions et résultats historiques restent enregistrés. Les affichages de contributions, de souvenirs et de références de vote appliquent les droits courants. Dans la réponse de participation, une référence de vote devenue inaccessible donne `votedSubmissionId: null`. Le participant conserve la référence à sa propre soumission. Une restriction ne libère pas la place de soumission et ne recalcule pas un résultat déjà clôturé. Rendre ensuite le voyage public peut exposer de nouveau une contribution qui satisfait encore les conditions applicables. Les agrégats historiques non nominatifs conservent leur contrat existant. [Repository des concours](../apps/api/src/community/photo-contests/photo-contest.repository.ts) · [Agrégats communautaires](../apps/api/src/community/repositories/community.repository.ts)
