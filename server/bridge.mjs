/**
 * Library bridge: exposes the sid-template-library REST shape
 * (docs/library-contract.md) by shelling out to the library CLI.
 *
 * The browser never spawns processes — it talks HTTP to this bridge when the
 * library API itself is not up yet (VITE_SID_LIBRARY_MODE=http with
 * VITE_SID_LIBRARY_API_BASE=http://127.0.0.1:8787).
 *
 * No auth, no writes: routes are read-only and every request must carry
 * creator_sid (§21/§35). Instantiation is deliberately not routed here.
 */

import http from "node:http";
import { execFile } from "node:child_process";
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

  return async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const creatorSid = url.searchParams.get("creator_sid");
      if (!creatorSid) {
        send(res, 400, { error: "creator_sid is required" });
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
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`library bridge listening on http://127.0.0.1:${port}\n`);
  });
}
