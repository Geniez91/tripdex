---
name: tripdex-visual-qa
description: Review rendered TripDex UI in read-only mode after meaningful layout, navigation, dialog, responsive, or visible state changes. Use after implementation and targeted validation; skip backend, schema, test-only, and visually unchanged work unless requested.
---

# TripDex Visual QA

Inspect the rendered experience and report concrete visual or interaction regressions. Code review owns implementation correctness. This workflow does not redesign, certify accessibility, or fix findings.

Invoke with `$tripdex-visual-qa baseline=<commit> head=<commit> routes=<optional> intent=<optional>`. For an uncommitted milestone, review the running worktree against its baseline, including affected new files, and label the target ?worktree?. For committed work use the current commit when head is omitted. Resolve the baseline from the supplied change when unambiguous. Record the actual range, and infer routes from changed pages, components, navigation, and styles when routes are omitted. Keep the review to affected surfaces. Read the responsive guidance in [AGENTS.md](../../../AGENTS.md).

## Read-only boundary

Use an existing development session or start the normal local web server with `npm run dev:web`; start `npm run dev:api` only when needed and already configured. Use the available browser or existing Playwright tooling for rendered inspection. Inspect a spec before running it to ensure it will not write application data. Use existing or already seeded data, and an existing authenticated session if available. Do not seed or migrate a database, create/edit/delete trips, places, preferences, or account data, change configuration, edit source, format, autofix, stage, commit, or push. Screenshots may be captured outside the tracked tree; avoid including credentials or unnecessary personal data.

## Inspect

1. Check Git status and inspect the requested diff before opening the browser. Use it to scope the rendered review and identify expected behavior, not to declare a visual verdict. Confirm the running app corresponds to the requested revision without switching or overwriting the worktree.
2. Reuse screenshots and interaction evidence from targeted browser tests when they cover the same revision, routes, states, and viewports. Inspect the rendered captures yourself and exercise remaining gaps. Report separately what was seen on screen, which interactions used simulated sessions or API data, and which backend behavior was independently verified. A mocked API demonstrates browser behavior only. Cite existing targeted integration evidence when available; avoid another E2E run solely to repeat it.
3. Review at about **1440 px** and **390 px** by default. Add an intermediate width only when affected. Record each viewport actually checked; desktop success does not establish mobile success.
4. Choose the relevant available states: populated, empty, loading/error when safely observable, selected, long labels, single/multiple items, missing image. Inspect hierarchy, density, grid/column fit, wrapping, clipping, horizontal overflow, image crop/fallback, visible focus and practical touch targets. Check dialogs, sticky elements, and overlap with bottom navigation where relevant.
5. For navigation changes, exercise destination and active state, Back/Forward, direct refresh, desktop header, mobile bottom bar, account access, and guest/authenticated variants when safely reachable. Verify the intended interaction, not merely the URL. For example, if the global Add Trip `+` should open a dialog, activate it and check whether the dialog opens. The known hash target `/#trip-form-title` is a prompt to check behavior, not evidence of a rendered finding.
6. Judge against TripDex's contemporary atlas and personal travel journal: paper/ivory, ink hierarchy, atlas blue for exploration, terracotta for travel actions, sage for factual visits, selective gold, and distinct system status colors. Look for observable drift such as excessive panels, shadows, chips, status colors, or cards that are too large or too small for their content. Use exact pixel comparisons only with an explicit reference.

## Verdict and report

- **BLOCKER** — UI unusable or a primary flow cannot be completed.
- **MAJOR** — clear user-facing regression or substantial responsive/navigation problem.
- **MINOR** — real visual or interaction defect that does not block the flow.
- **POLISH** — optional refinement that does not affect acceptance.

Use **FAIL** for any BLOCKER, MAJOR, or meaningful MINOR regression requiring correction. Use **PASS WITH POLISH** for optional refinements only, otherwise **PASS** when the relevant rendered scope was checked and has no acceptance findings. If a browser or required dev server cannot start, or the app cannot be rendered at all, use **VISUAL QA NOT RUN** and log what was attempted. For partial inspection report unverified scenarios explicitly; use **VISUAL QA NOT RUN** if a required viewport or primary interaction is unverified and no observed regression already warrants FAIL. Never substitute static inspection or test output for rendered verification.

Use this report shape:

```text
TRIPDEX VISUAL QA

Scope:
...

Viewports:
...

Verdict:
PASS | PASS WITH POLISH | FAIL | VISUAL QA NOT RUN

Findings:
[severity] route — viewport
Observed:
Expected:
Impact:
Reproduction:
Screenshot: <if available>

Unverified:
...
```

If reviewed scope has no findings, state: “No visual or interaction regressions found in the reviewed scope.” Omit Unverified when everything relevant was checked. For NOT RUN, report the startup failure without inventing findings; a short manual checklist is optional.

Workflow: implementation → targeted tests → code review → Visual QA for meaningful UI changes → separate implementation pass for accepted findings → targeted QA rerun.
