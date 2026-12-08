# sid-template-library contract (proposed)

Status: **proposal for coordination** — `sid-template-library` does not exist
yet (GitHub verified read-only 2026-12-07). `sid-saas` consumes this shape
through `src/data/httpLibraryClient.ts`; the CLI argv lives in
`server/cliContract.mjs`. If the library steward lands a different shape, those
two files are the only places `sid-saas` must change.

All requests carry the tenant scope. The web client sends it as a
`creator_sid` query parameter; the CLI takes `--creator-sid <sid>`.

## REST (read-only)

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/templates` | `q`, `classification`, `division`, `creator_sid` | `{ query, total, templates: TemplateSummary[] }` |
| GET | `/templates/:id` | `creator_sid` | `TemplateDetail` (summary + `manifest` + `provenance`) |
| GET | `/divisions` | `creator_sid` | `{ divisions: string[] }` |

- 400 if `creator_sid` is missing; 404 for unknown template; other errors as
  non-2xx JSON `{ "error": string }`.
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

Proposed argv (per §21 CLI responsibilities: search, get, list divisions,
inspect provenance), JSON on stdout:

```
sid template search [--query q] [--classification c] [--division d] \
    --creator-sid <sid> --json
sid template get <id> --creator-sid <sid> --json
sid template list-divisions --creator-sid <sid> --json
sid template provenance <id> --creator-sid <sid> --json
```

`server/bridge.mjs` maps the REST table onto these commands
(`SID_CLI_BIN` selects the binary, default `sid`).

## Acceptance both sides must keep (§21)

- Searching "Rust" returns the single approved Rust template with provenance.
- Rebuilding the index is deterministic.
- Agents can search and read but cannot mint themselves.
