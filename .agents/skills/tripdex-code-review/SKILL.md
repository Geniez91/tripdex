---
name: tripdex-code-review
description: Review a TripDex commit, range, or worktree in a separate, read-only task. Use for requested reviews of meaningful implementation slices to find concrete regressions and verify relevant TripDex invariants.
---

# TripDex Code Review

Review independently of implementation. Report findings for the product owner to decide. Do not fix findings, modify application files, stage changes, or change the database. Preserve any existing worktree changes.

## Method

1. Select the review mode and record the baseline and target:
   - **PRE-COMMIT** (default for milestones). Confirm the explicit baseline. Use `git status --short`, `git diff --cached <baseline>` and `git diff` to account for staged and unstaged changes. Inspect the combined tracked result with `git diff <baseline>`. List untracked files with `git ls-files --others --exclude-standard` and open the actual new files. HEAD may still equal the baseline.
   - **COMMIT REVIEW**. Review the requested commit against its direct parent, or the exact requested range. Isolate it from subsequent and uncommitted changes.
   - Identify unrelated changes separately. If any in-scope content could not be inspected, mark the review incomplete, identify the omission, and withhold checkpoint acceptance.
2. Read AGENTS.md and inspect the changed code and tests at the reviewed revision. Trace callers, authorization, persistence, and public/private contracts where needed. Read schema and generated contracts when the diff relies on them.
3. Verify claims from the evidence. Use targeted static checks or tests only when they help settle a specific question. State what the checks prove and where mocks or an alternate database limit the result. Avoid broad suites.
4. Order meaningful findings by severity. Keep pre-existing issues separate unless the commit introduces or worsens them. Say explicitly when there are no meaningful findings.

## What to check

- **Travel facts and privacy.** Trip is the source of truth. Visits are explicit and Country, City, and Place history comes from persisted relations. Browsing, discovery, materialization alone, and residence do not create visits. Never infer canonical `Place.cityId` from browsing. Owners may read their private trips. Public and Community contracts must not leak them. City or Place completion requires a defensible finite denominator. Provider failures must degrade safely, with no new billing risk.
- **Shared policies.** For a changed rule, follow the affected read and mutation paths. Check the viewer, UTC boundary, block direction, and filtering before pagination or signing where relevant. A passing helper test alone cannot establish that each consumer applies the rule.
- **Correctness and boundaries.** Check ownership, failure and retry behavior, cardinality, distinct counts, multi-country trips, revisits, nullable relations, races and idempotency where relevant. Look for concrete risks from misplaced business logic, accidental raw Prisma contracts, duplicated reads, N+1 queries, unnecessary abstractions, or provider-specific logic in the canonical domain.
- **Tests and scope.** Check meaningful negative and edge cases, whether mocks bypass the claim under test, and whether assertions would catch a regression. Look for unrelated changes, generated churn, lockfile noise, secrets, risky migrations, unnecessary schema changes, or committed reports.
- **Frontend when relevant.** Check loading, error and empty states, responsive behavior, accessibility, navigation, whether labels match data, and appropriate Vuetify and theme usage. Report defects without proposing a redesign.

Check only dimensions relevant to the diff. Exclude stylistic preferences, speculative scale or refactors, and requests for comments or tests without a concrete need.

## Report

Use the following sections:

- `# TripDex Code Review — <commit>`
- `## Verdict` with **PASS**, **PASS WITH MINOR FINDINGS**, **CHANGES RECOMMENDED**, or **BLOCKED**, followed by 2–4 sentences.
- `## Findings` in severity order. Use `### [SEVERITY] Short title` with **Evidence** (path and relevant lines or behavior), **Risk** (concrete consequence), and **Recommendation** (smallest appropriate correction). Avoid large replacement implementations.
- `## Invariants checked` with the relevant invariants and their outcomes.
- `## Test assessment` with what existing tests prove and any meaningful gaps.
- `## Scope assessment` with whether the commit stayed within the intended slice.
- `## Final recommendation` with one of: accept checkpoint, fix findings before next milestone, or block checkpoint.

A BLOCKER requires BLOCKED; an IMPORTANT finding requires CHANGES RECOMMENDED or BLOCKED. Resolve both before accepting the checkpoint. Use PASS WITH MINOR FINDINGS for minor findings only and PASS for a complete review with no meaningful findings.

Use only these finding severities:

- **BLOCKER** — correctness, privacy, security, data-integrity, or product-invariant violation that should be fixed before continuing.
- **IMPORTANT** — concrete defect or meaningful regression risk that should normally be fixed before the next milestone.
- **MINOR** — real low-impact issue, optional unless trivial.
