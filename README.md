# sid-saas

The SID commercial application (handoff Part X). This repository currently holds
the **Phase 4 first milestone only**: a read-only web UI over the template
library — search, template detail, provenance view.

## Status and boundaries

- **Read-only slice.** No instantiation flow (gatekeeper-only, §21), no
  approval interface, no authentication, no billing, no customer data.
- Open decisions 6 (OpenBot commercial/fork), 7 (Phase 4 UI base) and 10
  (deployment/billing model) remain with Bínò; nothing here pre-decides them.
- `creator_sid` is the tenant key on every library request (§35/§21);
  cross-tenant access is rejected by default.
- Built locally with a clean git history, ready to push once GitHub write is
  approved. Nothing exists on GitHub yet (verified read-only 2026-12-07).

## Layout

```
src/domain/types.ts        domain types (§16 manifest + provenance shape)
src/data/                  LibraryClient port: fixture | http(± CLI bridge)
src/app/                   hash router, pages, presentational components
server/cliContract.mjs     CLI argv for sid-template-library (§21)
server/sid-template-library.mjs  fixture-backed CLI (default for the bridge)
server/fixtures.mjs        EXAMPLE fixture index for that CLI (shipped default)
server/seed/real-templates.json  REAL seed index (HelixMain SID repos + card-protocol)
server/build-real-seed.mjs regenerates the real seed from sibling checkouts
server/bridge.mjs          read-only REST bridge that shells out to the CLI
docs/library-contract.md   proposed API contract (coordination document)
```

## Run

```sh
npm install
npm test          # vitest: clients, contract, bridge, render guards
npm run typecheck # tsc --noEmit
npm run build     # typecheck + vite build
npm run dev       # fixture mode (EXAMPLE data) on http://localhost:5173
```

### Data-source modes

| Mode | When | Notes |
|---|---|---|
| `fixture` (default) | library not built yet | EXAMPLE records, scoped to `EXAMPLE_CREATOR_SID` |
| `http` → library API | `sid-template-library` REST is up | `VITE_SID_LIBRARY_API_BASE` points at it |
| `http` → bridge | always (in-repo CLI) | `npm run bridge` (default port 8787) serves the REST shape by shelling to the fixture-backed `server/sid-template-library.mjs` (`SID_CLI_BIN` overrides) |

```sh
VITE_SID_LIBRARY_MODE=http \
VITE_SID_LIBRARY_API_BASE=http://127.0.0.1:8787 \
VITE_SID_CREATOR_SID=<tenant> \
npm run dev
```

`VITE_SID_CREATOR_SID` is required in http mode: no request leaves the browser
without the tenant scope.

## Tests

- `src/data/fixtureLibraryClient.test.ts` — search returns the single Rust
  template with provenance (§21 acceptance shape, EXAMPLE data); other tenants
  get nothing (default-deny); classification/division filters.
- `src/data/httpLibraryClient.test.ts` — `creator_sid` on every request;
  missing scope refused; non-2xx → error; config validation.
- `src/app/router.test.ts` — route parsing and hash building.
- `src/app/render.test.tsx` — detail view shows §16 manifest and §17
  provenance and contains **no buttons or forms** (read-only guard).
- `server/cliContract.test.mjs` — proposed argv always carries
  `--creator-sid … --json`.
- `server/bridge.test.mjs` — routing, 400 without scope, 405 on writes,
  404 unknown, 502 CLI failure, no-store JSON headers.
