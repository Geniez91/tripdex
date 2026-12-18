---
name: privacy-impact
description: Before implementing changes to visibility, authorization, friendship, blocking, social interactions, or signed media exposure, identify affected TripDex reads, writes, and side effects.
---

# Privacy Impact

Start with the resource, the proposed change, and the actors whose access could change.
Use the entry point and existing policy to find concrete consumers. Stop tracing once the
affected boundaries are accounted for. Keep the analysis local to the change.

## TripDex rules

- Profile visibility caps Trip visibility. The owner retains access to private and future Trips.
- A future Trip stays owner-only until its first UTC civil day.
- FRIENDS access requires an accepted friendship. A pending request grants no access.
- A block in either direction prevents authenticated social access between the accounts.
- Anonymous public projections have no viewer identity. Check what they may disclose independently.
- Preserve explicit travel facts and distinguish private owner history from permitted public projections.

## Trace affected boundaries

1. **READ** ? Identify endpoints and projections that expose the resource to each affected viewer.
   Locate the authorization point before pagination, serialization, caching or cover signing.
2. **WRITE** ? Find mutations that create or reference it. Check actor and target at the write
   boundary even when a selection list already filters eligible choices.
3. **DERIVED DATA** ? Check returned identifiers, counts, aggregates and rankings for indirect
   disclosure. Identify the intended audience of the derived value.
4. **SIDE EFFECTS** ? Identify votes, submissions, consumed slots, signed URLs or other persisted
   changes that an unauthorized operation might still produce.
5. **CONCURRENCY** ? Identify permissions that can change between check and use. Where ordering
   matters, locate the transaction and the synchronization shared with the permission writer.
6. **HISTORICAL STATE** ? Determine what happens to existing records and references after a
   visibility change or block. Distinguish hiding a reference from changing a historical count.

## Handoff

Record only applicable paths, the policy to reuse, and any uncovered consumer. For each
material risk, name the expected allowed and denied outcomes and the evidence needed.
Flag unresolved product decisions before changing historical semantics.

Pass the relevant cases to targeted-validation. This is a short pre-implementation analysis;
test execution and independent review of the resulting diff belong to their respective skills.
