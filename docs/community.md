# Statistiques communautaires et résidence

L’Explorer (`/`) affiche la fréquentation communautaire par année. La carte personnelle reste disponible sous `/profile/map`. Le profil (`/profile`) permet de choisir ou d’effacer son pays de résidence.

## API

- `GET /community/countries?year=2026` est public. L’année est obligatoire, sur quatre chiffres, entre `0001` et `9998`. Les paramètres supplémentaires sont rejetés.
- `GET /me/residence` retourne `{ residenceCountry: Country | null }` pour le compte authentifié.
- `PUT /me/residence` accepte uniquement `{ residenceCountryId: string | null }`. `null` efface la résidence. Un pays inconnu est rejeté avec `400`.

Les statistiques retournent `year`, `asOfDate` (date UTC) et tous les pays du référentiel. Chaque pays contient `country`, `travelers`, `travelersNow`, `trending` et `topOrigins`. Aucune identité individuelle ni donnée de voyage individuelle n’est renvoyée.

## Règles de calcul

- Un voyageur compte une seule fois par pays dans l’année, même avec plusieurs voyages.
- Un voyage est compté s’il chevauche l’année sélectionnée. Sans date de fin, seule la date de début compte. Les voyages futurs sont exclus avant leur date de départ UTC.
- `travelersNow` compte les voyageurs dont le séjour contient la date UTC actuelle, bornes incluses, avec une date de fin renseignée. Ce nombre est indépendant de l’année sélectionnée et provient des dates déclarées, pas d’une géolocalisation.
- `trending` vaut `true` à partir de dix voyageurs dans l’année.
- Les cinq premiers pays de résidence sont classés par nombre de voyageurs distincts, puis par identifiant du pays en cas d’égalité. La résidence actuelle est utilisée ; ce n’est pas un historique des résidences. Les résidences non renseignées sont exclues du classement.
- Les réponses utilisent `Cache-Control: no-store` (également `private` pour la résidence). Une panne renvoie `503`, sans transformer une erreur en zéro voyageur.

## Base et validation

La migration `20260910T2245_user_residence_country` ajoute une colonne nullable, un index et une clé étrangère avec `ON DELETE SET NULL`. Les anciens comptes n’ont pas de résidence par défaut.

`npm run test:db:community --workspace=api` vérifie les agrégations et les modifications de résidence avec PostgreSQL et le runtime Prisma réels. Les fixtures sont intégralement annulées par transaction. Les validations d’entrée et le contrat HTTP sont aussi couverts par `npm test` et `npm run test:e2e --workspace=api`.

`npm run test:community --workspace=web` lance les scénarios navigateur communautaires, Explorer et passeport sur un serveur de test dédié au port 3098, avec des réponses API simulées. Les scénarios couvrent les formats bureau, tablette et mobile, la navigation clavier, les changements d’année et la récupération après erreur. Pour utiliser Chrome installé sous PowerShell :

```powershell
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:community --workspace=web
```


## M9.1 - privacy foundation

User profiles default to PRIVATE, including existing accounts. A public Trip alone
never opts a profile into social exposure. FRIENDS profiles remain owner-only until
relationships exist. Trip visibility stays public/private until M9.2.

Individual Community activity, Country recent Trips and contest photo projections
require a PUBLIC profile, a public Trip and a started UTC civil day. Filters run in
SQL before pagination and signed-cover generation. Existing profiles therefore no
longer contribute individually visible Trips by default. Owner Journal/detail and
future/private owner access are unchanged. Never reuse the /me DTO publicly: it
contains email and internal identity.

Personal travel, contest submission/vote and preference tables require backend
access: RLS enabled, no direct grants to PUBLIC/anon/authenticated. The development
backend uses postgres with BYPASSRLS; deployments must retain a trusted server role.
No permissive client policies are installed. Reversing these grants would reopen
access; rollback must be deliberate, never an automatic broad grant restoration.

Anonymous aggregate statistics still include started private travel. They expose no
user IDs or individual records, but exact low counts and residence origin buckets
permit inference with outside knowledge. No immediate identified-person disclosure
was demonstrated by the repository audit; this remains a documented small-cohort
risk, not a reason to redefine the feature as public-Trips-only in M9.1.

Already issued signed media URLs remain valid until expiry. New URLs for hidden
Trips must not be issued through public projections. Catalog caching is unchanged.
