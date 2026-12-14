# G1–G9 template merge gate — SID decision (2026-12-14)

Decided by the SID steward under the 2026-12-14 user decision recorded at
the top of `business/AGENT-CHECKLIST.md` ("Bino is authorised to make the
best SID decision (G1-G9 template merge gate): SID steward to decide,
document rationale, and proceed; no longer waiting on the user").

## Honest evidence limit

The individual G1–G9 gate texts are **not recorded in any SID repo**
(searched 2026-12-14). What the repos and checklists do record is the
gate set's function: approve/reject template merges before template
extraction → library core (`AGENT-CHECKLIST.md` SID decisions list;
handoff order "G1–G9 merges → template extraction → library core").
Each row below therefore records the evidence actually present in the
SID repos for that gate number and decides conservatively where it is
thin. Every "defer" is reversible by landing the named evidence in-repo;
nothing here mints an agent or merges an external template family.

## Decisions

| Gate | Decision | Rationale (evidence in SID repos) |
|---|---|---|
| G1 | **Approve** library-core structure | The 6-entry real seed (`server/seed/real-templates.json`) carries per-entry manifest hash, source repo and licence, recomputed and asserted in `server/realSeed.test.mjs` ("hashes are real sha256 over the manifest"). Structure exists and is proven; approving it changes nothing live. |
| G2 | **Approve** seed determinism | Rebuild from sibling checkouts is byte-identical where siblings exist (`realSeed.test.mjs`, in-place 75/75 at §14); standalone checkouts now skip by name via `missingSiblingCheckouts` instead of failing opaquely. Reversible, no data movement. |
| G3 | **Defer** merging the wider 174-family corpus as production templates | The corpus and its per-family licence/provenance records are not in this repo (only the 6 source-repo entries above are). Merging families without per-family evidence would repeat the "invented pass" failure mode. Revisit when each family lands with the fields in `docs/template-library-structure.md`. |
| G4 | **Approve** the publishing gate as the merge path | `commercialPublishingGate` (`server/sid-template-library.mjs`) already refuses non-commercial or invalid entries by name (asserted in `realSeed.test.mjs` for `card-protocol`). Corpus merges, when evidence exists, go through this gate — never around it. |
| G5 | **Approve** templates ≠ agents invariant | Seed entries are templates with `templateId`/version/hash, not minted SIDs; no SID is created anywhere in this repo (§13 authz map: mint/version/resolve is `sid` core's surface, named unauthenticated-by-absence here, not invented). Instantiation stays gatekeeper-minted in `sid` core. |
| G6 | **Defer** likeness/consent-bearing families | No consent records for template families exist in-repo (consent machinery lives in `sid-asset-gateway` for assets, proven 67/67 at §14). Any family whose source involves a person's likeness, voice or personal records stays out until a consent record is attached per family. |
| G7 | **Approve** tenant isolation for the library surface | Bridge token scoping binds tokens to tenant lists and refuses `creator_sid` spoofing before the CLI runs (§13, `docs/authz.md`, 74/74 at §14). The library core is safe to build on; live-company proof remains a named skip below. |
| G8 | **Defer** premium-provider template/render bindings | Free route + premium route applies registry-defaults-only (`sid-render-adapters` registry, credential references never resolved, §13). No real credentials exist in-repo, so premium bindings stay declared-but-unexercised — named skip, not a pass. |
| G9 | **Approve** reversibility of this whole decision | All approvals above cover structure already built and tested; all deferrals keep the current seed byte-identical. Any gate can be revisited by a later commit adding evidence; no stored SID, genome or manifest hash moves (proven at §14 old-vs-current code). |

## What this unlocks now

- Template library **structure** in `sid-saas` is approved and stands:
  seed → CLI (`server/sid-template-library.mjs`) → bridge → UI, with
  `validateTemplates` / `commercialPublishingGate` as the merge path.
  See `docs/template-library-structure.md`.
- Nothing else in `sid-saas` changes behaviour: no new endpoint, no
  extraction of external families, no minting.

## Named skips (not fake passes)

- **Live company**: tenancy is proven against fixtures/tokens, not a
  real company tenant. Needs a live company + credentials.
- **Real credentials / premium providers**: registry defaults only;
  secrets would be vault references, none exist in-repo to exercise.
- **Physical proof**: pixel-identity QC (AuraFace/DINOv2) in
  `sid-character-engine` still needs the character-engine licence
  decision (`sid-character-engine/docs/authz.md` states no auth
  boundary; licence gate unchanged by this decision).
- **174-family corpus**: source material and per-family
  licence/provenance/consent evidence are absent from the SID repos;
  G3/G6 defer until they land.
