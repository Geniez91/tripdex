---
name: tripdex-technical-documentation
description: Maintenir les contrats API TripDex, les descriptions Swagger/OpenAPI existantes, les ADR et le changelog lorsqu’une fonctionnalité modifie un comportement observable ou consigne une décision d’architecture. Vérifier la concordance de la documentation technique avec l’implémentation et les preuves de validation ciblée.
---

# Documentation technique TripDex

Suivre [AGENTS.md](../../../AGENTS.md). Partir du delta approuvé et repérer le document existant le plus pertinent. Examiner les sources qui établissent le contrat, puis mettre à jour uniquement la documentation touchée.

## Documenter le contrat

- Suivre le contrôleur et les DTO à travers les guards et les règles des services. Examiner ensuite le consommateur frontend de l’API et les tests pertinents s’ils existent. Consigner la méthode HTTP et la route effective, l’authentification, les permissions, la structure des requêtes et réponses, la sémantique de l’omission et de `null` et les statuts d’erreur établis. Inclure la pagination, les dates, le cache ou le comportement des liens signés lorsque cela affecte les consommateurs. Utiliser des exemples synthétiques conformes au contrat.
- Pour Swagger/OpenAPI, identifier la source de vérité existante avant toute modification. Mettre à jour la spécification ou les annotations existantes avec le workflow du dépôt si le livrable le demande. Vérifier la cohérence des opérations, schémas, règles de sécurité et exemples. En l’absence de support OpenAPI, documenter le contrat dans le Markdown technique pertinent et signaler le manque. L’introduction de Swagger, d’un générateur ou d’une dépendance relève d’une décision de périmètre distincte.
- Rédiger un ADR lorsqu’une décision d’architecture approuvée nécessite une justification durable. Consigner le contexte, la décision, les alternatives considérées et les conséquences. Identifier clairement les décisions proposées ou remplacées et référencer l’approbation ou la décision précédente si elle est disponible.
- Mettre à jour le changelog pertinent si le delta change un comportement observable ou la compatibilité. Décrire le public concerné, le comportement attendu et les actions éventuelles de migration. Suivre la convention de release du projet et laisser les dates ou versions de release non renseignées tant qu’elles ne sont pas vérifiées.

## Vérification et transmission

- Comparer le document et les exemples à l’implémentation et aux preuves ciblées existantes. Vérifier les chemins référencés, les liens, les statuts et les schémas. Exécuter un contrôle documentaire existant s’il est disponible et utile. Réutiliser les preuves pertinentes du Developer et du Reviewer.
- Rapporter les chemins des documents, la révision source, les preuves du contrat, les contrôles et les écarts non résolus. Si les sources divergent sur un comportement significatif, signaler l’écart exact au Supervisor. Expliciter le comportement observé et la décision proposée.
