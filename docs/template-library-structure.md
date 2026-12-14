# Template library structure (approved by G1–G9 decision, 2026-12-14)

Decision record: `docs/g1-g9-decision.md`. This page states the structure
that decision approves and the evidence bar for future merges. It adds no
new surface; every component below already exists and is tested.

## Structure (built, proven)

| Layer | Where | Proof |
|---|---|---|
| Seed index | `server/seed/real-templates.json` (6 provenanced entries) | `realSeed.test.mjs`: real sha256 manifest hashes, licences, source repos |
| Seed builder | `server/build-real-seed.mjs` | deterministic rebuild in-place; `missingSiblingCheckouts` names absent siblings standalone |
| Library CLI | `server/sid-template-library.mjs` | tenant-scoped, JSON stdout; `validateTemplates`, `commercialPublishingGate` |
| Bridge | `server/bridge.mjs` (127.0.0.1, default port 8787) | §13 authz map (`docs/authz.md`): token scoping, loopback rule, audit log |
| UI | `src/` app + `src/data/` clients | fixture/http modes, `npm run build` green at §14 |

Invariants: templates are not agents (no SID is minted here); secrets
never appear in templates or the seed; a template becomes an agent only
through gatekeeper minting in `sid` core (template + Card.md → unique
SID, SIDs never merged).

## Merge bar for any future family (174-family corpus included)

A family may be merged only when its entry lands in-repo carrying:

1. `manifest.hash` — real sha256 over the stable-JSON manifest (recomputed by test).
2. `manifest.sourceRepositories` + `sourceLicenses` + attribution requirements.
3. `provenance.sources[]` matching the manifest, `personalRecordsExcluded` stated.
4. `classification` such that `commercialPublishingGate` passes it (or it stays non-commercial and unpublished).
5. Consent record attached if the source involves likeness/voice/personal records (G6).
6. `lintVerdict` recorded honestly — `pending` is allowed as a stated value, a fake `pass` is not.

Entries failing any row are refused by name by the existing gate/tests;
that refusal is the intended behaviour, not a bug to work around.

## Provider routes

Free route + premium route applies as elsewhere: registry-selected
defaults only, swappable by configuration, secrets as vault references
only. No provider credential exists in this repo; premium bindings are
named skips (G8), never exercised against fake keys.
