#!/usr/bin/env node
/**
 * sid-template-library CLI — fixture-backed, in-repo stand-in for the future
 * library binary (handoff section 21; contract in docs/library-contract.md,
 * argv built by server/cliContract.mjs).
 *
 * Commands (all read-only, JSON on stdout, --creator-sid required):
 *   template search [--query q] [--classification c] [--division d] --creator-sid <sid> --json
 *   template get <id> --creator-sid <sid> --json
 *   template list-divisions --creator-sid <sid> --json
 *   template provenance <id> --creator-sid <sid> --json
 *   template rebuild-index --json        (deterministic index fingerprint)
 *
 * Fixture-backed index: EXAMPLE records only (server/fixtures.mjs), scoped
 * to EXAMPLE_CREATOR_SID exactly like the web fixture client — any other
 * tenant sees nothing (default-deny). Agents can search and read; nothing
 * here mints, instantiates, approves or writes.
 */

import { createHash } from "node:crypto";
import { EXAMPLE_CREATOR_SID, FIXTURES } from "./fixtures.mjs";

export class CliError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
}

/** Stable JSON: object keys sorted recursively, compact separators. */
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const parts = Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`);
    return `{${parts.join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Build the search index deterministically: records sorted by id, divisions
 * sorted, fingerprint = sha256 of the stable-JSON index. Rebuilding from
 * the same fixtures always yields the same index and fingerprint.
 */
export function buildIndex(fixtures = FIXTURES) {
  const records = [...fixtures].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const divisions = [...new Set(records.map((t) => t.division))].sort();
  const body = { records, divisions };
  const fingerprint = createHash("sha256").update(stableStringify(body)).digest("hex");
  return { records, divisions, fingerprint };
}

function scopedRecords(index, creatorSid) {
  if (creatorSid !== EXAMPLE_CREATOR_SID) return [];
  return index.records;
}

function toSummary(t) {
  return {
    id: t.id,
    name: t.name,
    division: t.division,
    classification: t.classification,
    version: t.version,
    ...(t.summary ? { summary: t.summary } : {}),
  };
}

export function searchTemplates(index, params) {
  const q = (params.query ?? "").trim().toLowerCase();
  const matched = scopedRecords(index, params.creatorSid).filter((t) => {
    if (params.classification && t.classification !== params.classification) return false;
    if (params.division && t.division !== params.division) return false;
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.id.toLowerCase().includes(q) ||
      t.division.toLowerCase().includes(q) ||
      (t.summary ?? "").toLowerCase().includes(q)
    );
  });
  return { query: params.query ?? "", total: matched.length, templates: matched.map(toSummary) };
}

export function getTemplate(index, id, creatorSid) {
  const found = scopedRecords(index, creatorSid).find((t) => t.id === id);
  if (!found) throw new CliError(`template not found: ${id}`, 1);
  return found;
}

export function listDivisions(index, creatorSid) {
  const divisions = new Set(scopedRecords(index, creatorSid).map((t) => t.division));
  return { divisions: [...divisions].sort() };
}

export function getProvenance(index, id, creatorSid) {
  const found = getTemplate(index, id, creatorSid);
  return { templateId: found.id, provenance: found.provenance };
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      if (a === "--json") flags.json = true;
      else if (i + 1 < args.length) flags[a.slice(2)] = args[++i];
      else throw new CliError(`flag ${a} requires a value`, 2);
    } else positional.push(a);
  }
  return { flags, positional };
}

/**
 * Run one CLI invocation. Returns the exit code; JSON goes to io.out on
 * success and io.err on failure. Exported for tests (no process spawning).
 */
export function runCli(argv, io = {}) {
  const out = io.out ?? ((s) => process.stdout.write(s));
  const err = io.err ?? ((s) => process.stderr.write(s));
  const index = io.index ?? buildIndex();
  try {
    if (argv[0] !== "template" || !argv[1]) {
      throw new CliError(`usage: sid template <search|get|list-divisions|provenance|rebuild-index> --creator-sid <sid> --json`, 2);
    }
    const command = argv[1];
    const { flags, positional } = parseFlags(argv.slice(2));
    const creatorSid = flags["creator-sid"] ?? "";
    if (!creatorSid) throw new CliError("--creator-sid is required", 2);

    let result;
    if (command === "search") {
      result = searchTemplates(index, {
        query: flags.query ?? "",
        classification: flags.classification ?? "",
        division: flags.division ?? "",
        creatorSid,
      });
    } else if (command === "get") {
      if (!positional[0]) throw new CliError("template get requires an id", 2);
      result = getTemplate(index, positional[0], creatorSid);
    } else if (command === "list-divisions") {
      result = listDivisions(index, creatorSid);
    } else if (command === "provenance") {
      if (!positional[0]) throw new CliError("template provenance requires an id", 2);
      result = getProvenance(index, positional[0], creatorSid);
    } else if (command === "rebuild-index") {
      result = { records: index.records.length, divisions: index.divisions, fingerprint: index.fingerprint };
    } else {
      throw new CliError(`unknown template command: ${command}`, 2);
    }
    out(JSON.stringify(result) + "\n");
    return 0;
  } catch (e) {
    const code = e instanceof CliError ? e.code : 1;
    err(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) + "\n");
    return code;
  }
}

const isMain =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  process.exitCode = runCli(process.argv.slice(2));
}
