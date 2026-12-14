# sid-template-library contract (proposed)

Status: **proposal for coordination** for the REST shape — the CLI side is
now built in-repo: `server/sid-template-library.mjs` is a fixture-backed
implementation of the CLI below (EXAMPLE records, tenant-scoped, JSON on
stdout), and `server/bridge.mjs` defaults `SID_CLI_BIN` to it so the bridge
works end-to-end against fixtures. When the real `sid-template-library`
binary lands, point `SID_CLI_BIN` at it; only the fixture data source in
`server/fixtures.mjs` should need to change. `sid-saas` consumes this shape
through `src/data/httpLibraryClient.ts`; the CLI argv lives in
`server/cliContract.mjs`. If the library steward lands a different shape, those
two files are the only places `sid-saas` must change.

All requests carry the tenant scope. The web client sends it as a
`creator_sid` query parameter; the CLI takes `--creator-sid <sid>`.

`creator_sid` is **asserted, not authenticated**: it selects a tenant, it does
not prove a caller may read it. The bridge therefore refuses a non-loopback
peer unless `SID_BRIDGE_TOKEN` is set and the request carries
`Authorization: Bearer <token>` (constant-time compare, token never logged);
with no token configured, only loopback callers are served.

**Tenant scoping (added §13).** Set `SID_BRIDGE_TOKEN_SCOPES` to a JSON map of
token → allowed `creator_sid` list and the assertion becomes an authorisation:

```json
{"<token-a>": ["sid_creator-a"], "<token-b>": ["sid_creator-b"]}
```

A scoped token may only read the tenants it lists; anything else is `403
{"error":"token is not scoped to tenant <creator_sid>"}`, refused **before the
CLI runs**, so no foreign data is fetched or returned. A malformed map refuses
to start rather than falling back. With no map, one token still reads every
tenant — that is the named gap, not a hidden one. Full tenant authentication
(who a tenant is, not just which token) is still an open Phase 6 decision and
is not invented here.

**Rotation decision.** The bridge keeps **no** overlapping second token: it is
a loopback dev surface with one shared secret, so rotation is
restart-with-new-token. A grace window was considered and rejected because two
live tokens double the surface for no tenant-level benefit here; the decision is
recorded so it is a choice, not an omission.

## REST (read-only)

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/templates` | `q`, `classification`, `division`, `creator_sid` | `{ query, total, templates: TemplateSummary[] }` |
| GET | `/templates/:id` | `creator_sid` | `TemplateDetail` (summary + `manifest` + `provenance`) |
| GET | `/templates/:id/provenance` | `creator_sid` | `{ templateId, provenance }` (CLI `template provenance`) |
| GET | `/templates/:id/publishing-gate` | `creator_sid` | `{ templateId, publishable, reasons[] }` — Phase 6 commercial publishing gate (§25): validates, requires lint `pass` + personal records excluded; evaluates only, publishes nothing |
| GET | `/audit` | bearer token (owner-only; no `creator_sid`) | `{ count, entries[] }` — the append-only decision log |
| GET | `/divisions` | `creator_sid` | `{ divisions: string[] }` |

- 400 if `creator_sid` is missing; 401 for a missing/wrong bridge token; 403
  for an unauthenticated non-loopback peer; 404 for unknown template; other
  errors as non-2xx JSON `{ "error": string }`.
- No POST/PUT/DELETE: instantiation is gatekeeper-only and not routed here.

### Shapes (from handoff §16)

```
TemplateSummary { id, name, division, classification: "commercial"|"personal",
                  version, summary? }
TemplateDetail  = TemplateSummary + {
  manifest: { templateId, version, hash, classification,
              sourceRepositories[], sourceLicenses[],
              attributionRequirements[], excludedSources[],
              cleanRoomRequirements[], capabilityPacks[] },
  provenance: { sources[{repository, license, attribution?}],
                lintVerdict: "pass"|"fail"|"pending",
                personalRecordsExcluded, notes? } }
```

## CLI (fallback when no API is up)

Implemented argv (per §21 CLI responsibilities: search, get, list divisions,
inspect provenance), JSON on stdout. `--creator-sid` is required (exit 2
without it); unknown ids exit 1 with `{ "error": ... }` on stderr. The
index rebuild (`template rebuild-index`) is deterministic: records sorted
by id, fingerprint = sha256 of the stable-JSON index (§21 acceptance).

A different index can be loaded with `--index <path>` or `SID_TEMPLATE_INDEX`
(JSON array of TemplateDetail, or `{templates: [...]}`; an optional
`creatorSid` scopes it, omission = public catalog). The shipped default
remains the EXAMPLE fixtures; `server/seed/real-templates.json` is the real
seed built from the HelixMain SID repos + card-protocol by
`server/build-real-seed.mjs` (real names/versions, MIT provenance, sha256
manifest hashes recomputed at build).

```
sid template search [--query q] [--classification c] [--division d] \
    --creator-sid <sid> --json
sid template get <id> --creator-sid <sid> --json
sid template list-divisions --creator-sid <sid> --json
sid template provenance <id> --creator-sid <sid> --json
sid template validate --creator-sid <sid> --json
sid template publishing-gate <id> --creator-sid <sid> --json
```

`validate` (§21 manifest validation, bulk-import gate): checks every scoped
record's §16 manifest fields and §17 provenance, recomputes each
`manifest.hash`, prints `{checked, valid, errors}` and exits 1 when invalid.
The EXAMPLE fixtures fail its hash check by design (placeholder hashes);
the real seed passes.

`server/bridge.mjs` maps the REST table onto these commands
(`SID_CLI_BIN` selects the binary; default is the in-repo
`server/sid-template-library.mjs`).

## Acceptance both sides must keep (§21)

- Searching "Rust" returns the single approved Rust template with provenance.
- Rebuilding the index is deterministic.
- Agents can search and read but cannot mint themselves.

## Decision log

With `SID_BRIDGE_AUDIT_LOG` set, the bridge appends one JSON line per decision:
`seq`, `at`, `allow`/`refuse`, the named code (`read.allowed`,
`unauthorized.token`, `unauthorized.tenant-scope`, `method.not-get`,
`audit.read`), `surface`, `tenant` and a note. `GET /audit` is the owner-only
listing: it needs a configured bearer token even on loopback, and the read is
recorded too. An unwritable log answers `503` instead of serving the request,
and no token or body text is written.
