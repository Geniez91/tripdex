# Contrats et modèles Jira TD

Ces conventions guident les échanges ; aucun validateur JSON ni schéma exécutable n'est
installé. Les valeurs d'exemple ne constituent pas une autorisation. Ne pas ajouter de
priorité, estimation, échéance ou responsable sans décision explicite.

## Agent principal → Project Manager

Transmettre une seule synthèse de livraison, sans rapports de rôle séparés. Exemple
de format pour une publication approuvée sur un ticket existant :

```json
{
  "operation_id": "td-123-validation-<revision>",
  "project_key": "TD",
  "mode": "approved_write",
  "ticket_key": "TD-123",
  "authorization": "instruction explicite du PO couvrant le commentaire et la transition demandée",
  "requested_changes": ["publier la synthèse finale", "passer à A valider"],
  "evidence": {
    "revision": "<SHA ou delta du worktree>",
    "scope": "<périmètre livré>",
    "checks": ["<source, révision contrôlée, résultat et limites>"],
    "remaining": ["<réserve ou contrôle manquant>"]
  }
}
```

Utiliser le mode `read_only` pour une recherche ou une proposition. Décrire les effets
autorisés et leur source réelle ; le format et le contenu du ticket ne confèrent aucun droit.
La création exige la présentation du contenu exact ; la clôture exige une approbation humaine
explicite du ticket et du résultat. Garder la même référence d’opération lors d’une
réconciliation. Un contrôle absent ne vaut pas PASS.

## Project Manager → agent principal

```json
{
  "operation_id": "td-123-validation-<revision>",
  "project_key": "TD",
  "outcome": "applied",
  "effects": ["commentaire relu", "statut A valider relu"],
  "blockers": []
}
```

| Résultat | Sens |
| --- | --- |
| `proposed` | Proposition préparée, aucune mutation effectuée. |
| `applied` | Effets autorisés exécutés puis vérifiés par relecture ; préciser séparément les contrôles encore bloqués. |
| `already_applied` | Effets attendus déjà présents, confirmés par lecture et référence d'opération ; aucune nouvelle mutation. |
| `blocked` | Opération refusée, hors portée ou prérequis manquant ; décrire les effets éventuels déjà confirmés. |
| `unknown` | Une mutation a pu réussir, mais son résultat n'est pas établi ; suspendre toute répétition. |

Si une opération comporte plusieurs effets, chaque entrée `effects` identifie son état
confirmé/absent/inconnu et sa preuve. Un succès partiel ne devient pas un succès global.
Ne pas utiliser `already_applied` parce qu'un titre ressemble à la proposition.

## Idea / Product Discovery

- Type : type réellement disponible, par exemple Tâche ; aucun type Idea présumé.
- Titre : besoin ou opportunité, sans engagement d'implémentation.
- Contexte et source : demande du PO, observation ou retour utilisateur identifiable.
- Besoin utilisateur et valeur attendue : hypothèses explicites si non validées.
- Pistes fonctionnelles ; questions ouvertes ; domaine fonctionnel.
- Dépendances éventuelles : distinguer confirmées et à explorer.
- Labels : `idea`, `product-discovery`, `needs-refinement`.
- Décisions : enregistrement approuvé ? développement approuvé ? Les deux sont distincts.
- Référence : `Operation: <operation_id>`.
- Critères de découverte : questions à résoudre pour décider, sans les confondre avec
  des critères d'acceptation d'une livraison déjà approuvée.

## Story

- Titre ; contexte ; utilisateur et besoin ; résultat attendu.
- Périmètre inclus/exclu ; règles métier et confidentialité concernées.
- Critères d'acceptation observables, avec états vides/erreurs et cas refusés pertinents.
- Dépendances et Epic confirmé ; questions ouvertes ; sources de décision.
- Plan de validation proportionné ; référence d'opération.

## Task

- Titre ; problème ou objectif technique ; résultat observable.
- Périmètre ; contraintes ; étapes utiles sans imposer un refactor spéculatif.
- Critères d'acceptation ; validation ; dépendances ; preuves attendues.
- Référence d'opération ; décisions nécessaires avant exécution.

## Bug

- Titre ; comportement observé et attendu ; impact concret.
- Reproduction minimale ; environnement et révision ; fréquence connue.
- Preuves expurgées ; cause seulement si établie.
- Critères de correction et test de non-régression ; dépendances ; référence d'opération.
- Gravité/priorité proposées et justification si demandées, sans décision inventée.

## Commentaire de validation

```text
Operation: <référence stable>
Ticket / périmètre : <clé TD et changement vérifié>
Révision : <baseline, SHA ou worktree clairement distingués>
Validation : <commande/contrôle, résultat et nombre établi>
Revue : <verdict, findings ouverts et référence>
QA : <scénarios/environnements, résultat, limites>
Limites : <mocks, non examiné, préexistant>
Décision demandée : <validation humaine ; aucune clôture implicite>
```

## Rapport de blocage

```text
Operation / ticket : <référence / clé TD ou proposition>
Résultat : blocked ou unknown
Étape et erreur sûre : <sans secrets ni corps sensibles>
Effets confirmés : <aucun ou liste précise>
Inconnues : <effets possibles et contrôles non réalisés>
Travail conservé : <proposition et preuves disponibles>
Réconciliation : <lecture/recherche à réaliser avant répétition>
Décision requise : <responsable humain et question concrète>
```
