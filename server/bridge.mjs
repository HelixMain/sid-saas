/**
 * Library bridge: exposes the sid-template-library REST shape
 * (docs/library-contract.md) by shelling out to the library CLI.
 *
 * The browser never spawns processes — it talks HTTP to this bridge when the
 * library API itself is not up yet (VITE_SID_LIBRARY_MODE=http with
 * VITE_SID_LIBRARY_API_BASE=http://127.0.0.1:8787).
 *
 * No writes: routes are read-only and every request must carry creator_sid
 * (§21/§35). Instantiation is deliberately not routed here.
 *
 * Access control: creator_sid selects the tenant, so this bridge is a
 * cross-tenant read surface. A remote (non-loopback) peer must present the
 * bearer token from SID_BRIDGE_TOKEN; without a configured token only
 * loopback callers are served (the documented local dev path). The token is
 * compared in constant time and never logged.
 *
 * Tenant scoping: set SID_BRIDGE_TOKEN_SCOPES to a JSON map of
 * token -> allowed creator_sid list and the token stops being a claim of
 * identity: creator_sid outside the list is refused (403) before the CLI runs.
 * Scoped tokens are checked first; SID_BRIDGE_TOKEN is then ignored. With no
 * scope map, a single token reads every tenant — named as a gap in
 * docs/library-contract.md, not hidden here.
 *
 * Rotation: no overlapping second token. The bridge is a loopback dev surface
 * with one shared secret; rotation is restart-with-new-token, and the decision
 * (rather than a two-token window) is recorded in docs/library-contract.md so
 * it is a choice, not an omission.
 */

import http from "node:http";
import { execFile } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  buildGetArgv,
  buildListDivisionsArgv,
  buildProvenanceArgv,
  buildPublishingGateArgv,
  buildSearchArgv,
  parseJsonOutput,
} from "./cliContract.mjs";

/** @typedef {(argv: string[]) => Promise<string>} Runner */

/** @type {Runner} */
function defaultRun(bin) {
  return (argv) =>
    new Promise((resolve, reject) => {
      execFile(bin, argv, { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) {
          // Preserve stdout: gate/validate commands exit nonzero with a
          // valid JSON verdict on stdout (blocked != bridge failure).
          const failure = new Error(`${bin} ${argv[0] ?? ""} failed: ${stderr || err.message}`);
          failure.stdout = stdout;
          reject(failure);
        }
        else resolve(stdout);
      });
    });
}

/** Constant-time bearer comparison; a length mismatch is a plain false. */
function tokenMatches(expected, provided) {
  if (typeof provided !== "string" || provided.length === 0) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/**
 * Parse `SID_BRIDGE_TOKEN_SCOPES`, a JSON map of token -> allowed creator_sid
 * list. Fails closed: a malformed map stops the bridge from starting rather
 * than quietly falling back to the unscoped single token.
 */
export function parseScopes(raw) {
  if (raw === undefined || raw === null || raw === "") return {};
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(
      'SID_BRIDGE_TOKEN_SCOPES must be JSON: {"<token>": ["sid_creator-a", ...]}',
    );
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("SID_BRIDGE_TOKEN_SCOPES must be a JSON object of token -> tenants");
  }
  const out = {};
  let index = 0;
  for (const [key, tenants] of Object.entries(data)) {
    index += 1;
    if (typeof key !== "string" || key.length === 0) {
      throw new Error(`SID_BRIDGE_TOKEN_SCOPES entry ${index} has an empty token`);
    }
    if (
      !Array.isArray(tenants) ||
      tenants.length === 0 ||
      !tenants.every((t) => typeof t === "string" && t.length > 0)
    ) {
      throw new Error(
        `SID_BRIDGE_TOKEN_SCOPES entry ${index} must list at least one creator_sid`,
      );
    }
    out[key] = tenants.slice();
  }
  return out;
}

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(payload);
}

/**
 * @param {{bin?: string, run?: Runner}} opts
 * @returns {import("node:http").RequestListener}
 */
export function createBridge(opts = {}) {
  // Default CLI: the in-repo fixture-backed sid-template-library
  // (server/sid-template-library.mjs, executable). SID_CLI_BIN overrides.
  const defaultBin = fileURLToPath(new URL("./sid-template-library.mjs", import.meta.url));
  const bin = opts.bin ?? process.env.SID_CLI_BIN ?? defaultBin;
  const run = opts.run ?? defaultRun(bin);
  const token = opts.token ?? process.env.SID_BRIDGE_TOKEN ?? "";
  // Optional tenant scopes: { "<token>": ["sid_creator-a", ...] }. When set, a
  // token may only name the tenants it lists, so creator_sid stops being an
  // assertion and becomes an authorisation. Unset = the documented single-token
  // behaviour (any holder reads any tenant), which the authz map names as a gap.
  const scopes = opts.scopes ?? parseScopes(process.env.SID_BRIDGE_TOKEN_SCOPES);
  const scopedTokens = Object.keys(scopes);

  return async (req, res) => {
    try {
      // Access control first: creator_sid selects the tenant, so an
      // unauthenticated remote caller could read another tenant's library.
      const auth = req.headers?.authorization;
      const provided =
        typeof auth === "string" && auth.startsWith("Bearer ")
          ? auth.slice("Bearer ".length).trim()
          : "";

      let allowedTenants = null;
      if (scopedTokens.length > 0) {
        const match = scopedTokens.find((candidate) => tokenMatches(candidate, provided));
        if (!match) {
          send(res, 401, {
            error: "unauthorized: a bridge bearer token is required",
          });
          return;
        }
        allowedTenants = scopes[match];
      } else if (token) {
        if (!tokenMatches(token, provided)) {
          send(res, 401, {
            error: "unauthorized: a bridge bearer token is required",
          });
          return;
        }
      } else {
        // No socket (in-process test call) and loopback peers are local.
        const peer = req.socket?.remoteAddress ?? "";
        if (peer && !LOOPBACK.has(peer)) {
          send(res, 403, {
            error:
              "unauthorized remote peer: set SID_BRIDGE_TOKEN and send 'Authorization: Bearer <token>'",
          });
          return;
        }
      }

      const url = new URL(req.url ?? "/", "http://localhost");
      const creatorSid = url.searchParams.get("creator_sid");
      if (!creatorSid) {
        send(res, 400, { error: "creator_sid is required" });
        return;
      }
      // A scoped token may only read the tenants it lists. Refused before the
      // CLI runs, so no foreign data is fetched or returned.
      if (allowedTenants && !allowedTenants.includes(creatorSid)) {
        send(res, 403, {
          error: `token is not scoped to tenant ${creatorSid}`,
        });
        return;
      }

      if (req.method !== "GET") {
        send(res, 405, { error: "read-only bridge: GET only" });
        return;
      }

      if (url.pathname === "/templates") {
        const argv = buildSearchArgv({
          query: url.searchParams.get("q") ?? "",
          classification: url.searchParams.get("classification") ?? "",
          division: url.searchParams.get("division") ?? "",
          creatorSid,
        });
        const out = parseJsonOutput(await run(argv));
        send(res, 200, out);
        return;
      }

      if (url.pathname === "/divisions") {
        const out = parseJsonOutput(await run(buildListDivisionsArgv(creatorSid)));
        send(res, 200, out);
        return;
      }

      const gateMatch = url.pathname.match(/^\/templates\/([^/]+)\/publishing-gate$/);
      if (gateMatch) {
        const id = decodeURIComponent(gateMatch[1]);
        let raw;
        try {
          raw = await run(buildPublishingGateArgv(id, creatorSid));
        } catch (err) {
          // Blocked gate: CLI exits 1 with the verdict JSON on stdout.
          if (err?.stdout) raw = err.stdout;
          else throw err;
        }
        send(res, 200, parseJsonOutput(raw));
        return;
      }

      const provenanceMatch = url.pathname.match(/^\/templates\/([^/]+)\/provenance$/);
      if (provenanceMatch) {
        const id = decodeURIComponent(provenanceMatch[1]);
        const out = parseJsonOutput(await run(buildProvenanceArgv(id, creatorSid)));
        send(res, 200, out);
        return;
      }

      const detailMatch = url.pathname.match(/^\/templates\/([^/]+)$/);
      if (detailMatch) {
        const id = decodeURIComponent(detailMatch[1]);
        const out = parseJsonOutput(await run(buildGetArgv(id, creatorSid)));
        send(res, 200, out);
        return;
      }

      send(res, 404, { error: `no route: ${url.pathname}` });
    } catch (err) {
      send(res, 502, { error: err instanceof Error ? err.message : String(err) });
    }
  };
}

const isMain =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const port = Number(process.env.PORT ?? 8787);
  const server = http.createServer(createBridge());
  const scopes = parseScopes(process.env.SID_BRIDGE_TOKEN_SCOPES);
  const tokenConfigured = Boolean(process.env.SID_BRIDGE_TOKEN);
  const scoped = Object.keys(scopes).length;
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(
      `library bridge listening on http://127.0.0.1:${port} ` +
        (scoped
          ? `(${scoped} scoped token(s), tenant binding enforced)\n`
          : `(remote callers ${tokenConfigured ? "require a bearer token" : "refused: no SID_BRIDGE_TOKEN set"})\n`),
    );
  });
}
