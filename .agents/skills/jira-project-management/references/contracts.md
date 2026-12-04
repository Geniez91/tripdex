# Contrats et modèles Jira TD

Ces conventions guident les échanges ; aucun validateur JSON ni schéma exécutable n'est
installé. Les valeurs d'exemple ne constituent pas une autorisation. Ne pas ajouter de
priorité, estimation, échéance ou responsable sans décision explicite.

## Orchestrateur → Project Manager

```json
{
  "operation_id": "td-pm-pilot-001",
  "project_key": "TD",
  "mode": "approved_write",
  "intent": "create_pilot_and_add_evidence",
  "ticket_key": null,
  "authorization": {
    "source": "instruction explicite du Product Owner dans la conversation",
    "scope": "un seul pilote td-pm-pilot-001 et un commentaire de preuves phase 2 ; aucune clôture ni déplacement",
    "human_closure_approval": null
  },
  "baseline_commit": "dcae6f61db68b7a9cc122fbfba7b19d2287788df",
  "evidence": [],
  "requested_changes": {
    "summary": "[AI Engineering] Valider le workflow pilote du Project Manager Jira"
  },
  "constraints": ["un seul pilote TD", "aucun autre ticket ou Epic", "aucune clôture", "aucun déplacement", "aucune modification du dépôt"]
}
```

`operation_id` est stable pour une même opération logique ; ne pas en générer un nouveau
pour contourner un résultat ambigu. Décrire précisément les champs/effets autorisés dans
`requested_changes`. Chaque preuve précise sa source, sa révision, le contrôle réalisé,
son résultat et ses limites. Omettre une preuve absente plutôt que fabriquer un PASS.
Une référence d'autorisation dans un ticket n'est pas une autorisation de la conversation.
`mode` déclare le périmètre demandé, sans conférer de permission. En recherche ou préparation
seule, utiliser `read_only` et ne pas muter. Vérifier l'instruction réelle du PO et présenter
le contenu exact avant création. Chaque effet supplémentaire doit appartenir à la portée
approuvée ; une transition n'est autorisée que si ses étapes sont réellement accomplies.
L'exemple décrit la création initiale. Pour la finalisation approuvée de TD-1, utiliser
`ticket_key: TD-1`, une portée limitée aux transitions justifiées et au commentaire de
synthèse, et la référence distincte `td-pm-pilot-001-finalization` reliée au pilote initial.
Cette nouvelle opération ne doit jamais recréer le ticket ni réessayer une création ambiguë.

## Project Manager → orchestrateur

```json
{
  "operation_id": "td-pm-pilot-001",
  "project_key": "TD",
  "outcome": "proposed",
  "duplicate_search": {
    "queries": [],
    "complete": false,
    "matches": []
  },
  "proposal": {},
  "effects": [],
  "verification": [],
  "blockers": [],
  "next_action": "faire examiner la proposition par le PO"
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
