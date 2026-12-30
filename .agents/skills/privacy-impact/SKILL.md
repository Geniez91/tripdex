---
name: privacy-impact
description: Identifier les lectures, écritures et effets de bord TripDex touchés avant de modifier la visibilité, les autorisations, les amitiés, les blocages, les interactions sociales ou l’exposition de médias signés.
---

# Impact sur la confidentialité

Partir de la ressource, du changement proposé et des acteurs dont l’accès pourrait évoluer. Utiliser le point d’entrée et la politique existante pour identifier les consommateurs concrets. Arrêter la recherche après avoir couvert les frontières affectées. Limiter l’analyse au changement.

## Règles TripDex

- La visibilité du profil plafonne celle des `Trip`. Le propriétaire garde accès aux `Trip` privés et futurs.
- Un `Trip` futur reste réservé au propriétaire jusqu’à son premier jour civil UTC.
- L’accès `FRIENDS` requiert une amitié acceptée. Une demande en attente n’accorde aucun accès.
- Un blocage dans un sens ou dans l’autre empêche l’accès social authentifié entre les comptes.
- Les projections publiques anonymes n’ont pas d’identité de lecteur. Vérifier indépendamment ce qu’elles peuvent révéler.
- Préserver les faits de voyage explicites et distinguer l’historique privé du propriétaire des projections publiques autorisées.

## Frontières touchées

1. **LECTURE** — Identifier les endpoints et projections qui exposent la ressource à chaque lecteur touché. Localiser le contrôle d’autorisation avant la pagination, la sérialisation, la mise en cache ou la signature de la couverture.
2. **ÉCRITURE** — Identifier les mutations qui créent la ressource ou y font référence. Vérifier l’acteur et la cible au point d’écriture, même si une liste ne propose déjà que les choix éligibles.
3. **DONNÉES DÉRIVÉES** — Examiner les identifiants retournés, décomptes, agrégats et classements pour détecter les divulgations indirectes. Identifier le public visé par la donnée dérivée.
4. **EFFETS DE BORD** — Identifier les votes, soumissions, places consommées, URL signées et autres effets persistants qu’une opération non autorisée pourrait quand même produire.
5. **CONCURRENCE** — Identifier les permissions qui peuvent évoluer entre leur vérification et leur utilisation. Si l’ordre importe, localiser la transaction et la synchronisation partagée avec l’opération qui modifie les permissions.
6. **ÉTAT HISTORIQUE** — Déterminer le devenir des enregistrements et références existants après un changement de visibilité ou un blocage. Distinguer le masquage d’une référence de la modification d’un décompte historique.

## Vérification finale

Noter uniquement les chemins concernés, la politique à réutiliser et les consommateurs non couverts. Pour chaque risque significatif, préciser les résultats attendus pour les cas autorisés et refusés ainsi que les preuves nécessaires. Signaler les décisions produit non résolues avant de modifier la sémantique historique.

Cette analyse courte précède le changement d’accès ; elle ne nécessite ni audit séparé ni délégation. Couvrir les cas pertinents avec `targeted-validation` dans la campagne finale, sauf vérification nécessaire pour poursuivre sans risque.
