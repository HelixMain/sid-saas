# sid-saas bridge — authorisation map (§13)

The bridge (`server/bridge.mjs`) is the only HTTP surface in this repo. The
React app holds no credentials; it talks to this bridge or to the library API.

| # | Entry point | File:line | Check performed | Test |
|---|---|---|---|---|
| 1 | every request | `bridge.mjs:151` | scoped tokens: bearer must match a configured token, constant-time | `bridge.test.mjs` "an unknown token is refused even when the tenant exists" |
| 2 | every request | `bridge.mjs:189` | `creator_sid` must be in that token's tenant list → 403, before the CLI runs, no data returned | "creator_sid spoofing is refused before the CLI runs and returns no data" |
| 3 | every request | `bridge.mjs:161` | single-token mode: bearer must match `SID_BRIDGE_TOKEN` | "requires the token on loopback too once one is configured" |
| 4 | every request | `bridge.mjs:170` | no token configured + non-loopback peer → 403 (the regression that must stay loud) | "refuses a non-loopback peer when no token is configured" |
| 5 | every route | `bridge.mjs:194` | non-GET → 405, before any CLI call | "a write method on a read route is refused without touching the CLI" |
| 6 | every request | `bridge.mjs:79` | malformed `SID_BRIDGE_TOKEN_SCOPES` → the bridge refuses to start (fail closed) | "a malformed scope map refuses to start instead of falling back" |
| 7 | `GET /audit` | `bridge.mjs` audit route | owner-only: requires a configured bearer token even on loopback; read is appended as `audit.read` | `bridge.test.mjs` "the listing is owner-only..." |
| 8 | every decision | `bridge.mjs` `record()`/`deny()`, `server/audit.mjs` | one append per allow/refuse with named code and tenant; unwritable log → 503 before the CLI runs | "refuses the request when the log cannot be written" |
| 9 | every request | `bridge.mjs:189` | a refusal never echoes the token | same spoofing test (`not.toContain(TOKEN_A)`) |

## Rotation

No overlapping second token. This bridge is a loopback dev surface with one
shared secret, so rotation is restart-with-new-token; a grace window would
double the live surface with no tenant-level benefit. The decision is recorded
in `docs/library-contract.md` so it is a choice, not an omission.

## Unauthenticated by absence (named, not invented)

- **Mint / version / resolve.** Phase 6 acceptance is blocked on the user; no
  endpoint exists, so none is protected. When it lands it needs the same scope
  check plus a gatekeeper token, and the tests here are the template.
- **Real tenant identity.** A scoped token proves *which tenant list* a caller
  holds, not *who* the tenant is. Account-level authentication is an open
  Phase 6 decision.
- **CLI invocation.** `SID_CLI_BIN` is operator-controlled; a malicious binary
  path is an operator compromise, not a tenant boundary.
