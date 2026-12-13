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
 *   template validate --creator-sid <sid> --json      (exit 1 if any manifest/provenance error)
 *   template publishing-gate <id> --creator-sid <sid> --json  (Phase 6: exit 1 unless publishable)
 *   template rebuild-index --json        (deterministic index fingerprint)
 *
 * Default index: EXAMPLE fixture records (server/fixtures.mjs), scoped to
 * EXAMPLE_CREATOR_SID exactly like the web fixture client — any other
 * tenant sees nothing (default-deny). A different index can be loaded with
 * `--index <path>` or the SID_TEMPLATE_INDEX env var (JSON: an array of
 * TemplateDetail, or {"templates": [...]}); such a file may declare
 * "creatorSid" to scope it, or omit it for a public catalog readable by
 * any tenant that presents a --creator-sid. server/seed/real-templates.json
 * is the real HelixMain seed (build: server/build-real-seed.mjs);
 * the shipped default stays the fixtures so baseline tests stay green.
 * Agents can search and read; nothing here mints or writes.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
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
export function buildIndex(fixtures = FIXTURES, opts = {}) {
  const records = [...fixtures].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const divisions = [...new Set(records.map((t) => t.division))].sort();
  const body = { records, divisions };
  const fingerprint = createHash("sha256").update(stableStringify(body)).digest("hex");
  // scopeSid: only this tenant may read the index. Default (fixtures) is
  // the EXAMPLE tenant; a loaded file may set its own or null (public).
  const scopeSid = opts.scopeSid !== undefined ? opts.scopeSid : EXAMPLE_CREATOR_SID;
  return { records, divisions, fingerprint, scopeSid };
}

/** Load an index file (array of TemplateDetail, or {"templates": [...]}). */
export function loadIndexFile(path) {
  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new CliError(`cannot load template index ${path}: ${e.message}`, 2);
  }
  const records = Array.isArray(data) ? data : data?.templates;
  if (!Array.isArray(records) || records.some((t) => !t || typeof t.id !== "string")) {
    throw new CliError(`template index ${path} must be an array of records or { templates: [...] }`, 2);
  }
  const scopeSid = data && !Array.isArray(data) && "creatorSid" in data ? data.creatorSid : null;
  return buildIndex(records, { scopeSid });
}

function scopedRecords(index, creatorSid) {
  if (index.scopeSid && creatorSid !== index.scopeSid) return [];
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

const MANIFEST_ARRAY_FIELDS = [
  "sourceRepositories", "sourceLicenses", "attributionRequirements",
  "excludedSources", "cleanRoomRequirements", "capabilityPacks",
];

/**
 * Validate every scoped record against the §16 manifest / §17 provenance
 * shapes, including recomputing manifest.hash (sha256 over the stable-JSON
 * manifest with the hash field excluded — the build-real-seed formula).
 * Placeholder hashes (e.g. the EXAMPLE fixtures) fail honestly.
 * Returns { checked, valid, errors: [{ id, errors: string[] }] }.
 */
export function validateTemplates(index, creatorSid) {
  const records = scopedRecords(index, creatorSid);
  const errors = [];
  const seen = new Set();
  const check = (id, msgs, cond, msg) => { if (!cond) msgs.push(msg); };
  for (const t of records) {
    const msgs = [];
    const id = typeof t?.id === "string" && t.id ? t.id : "(missing id)";
    if (seen.has(t?.id)) msgs.push(`duplicate template id: ${id}`);
    seen.add(t?.id);
    check(id, msgs, typeof t?.name === "string" && !!t.name, "name must be a non-empty string");
    check(id, msgs, typeof t?.division === "string" && !!t.division, "division must be a non-empty string");
    check(id, msgs, typeof t?.version === "string" && !!t.version, "version must be a non-empty string");
    check(id, msgs, ["commercial", "personal"].includes(t?.classification),
      'classification must be "commercial" or "personal"');
    const m = t?.manifest;
    if (!m || typeof m !== "object") {
      msgs.push("manifest is required");
    } else {
      check(id, msgs, m.templateId === t.id, "manifest.templateId must equal id");
      check(id, msgs, m.version === t.version, "manifest.version must equal version");
      check(id, msgs, m.classification === t.classification, "manifest.classification must equal classification");
      for (const f of MANIFEST_ARRAY_FIELDS) {
        check(id, msgs, Array.isArray(m[f]) && m[f].every((x) => typeof x === "string"),
          `manifest.${f} must be an array of strings`);
      }
      check(id, msgs, Array.isArray(m.sourceRepositories) && m.sourceRepositories.length > 0,
        "manifest.sourceRepositories must be non-empty");
      check(id, msgs, Array.isArray(m.sourceLicenses) && m.sourceLicenses.length > 0,
        "manifest.sourceLicenses must be non-empty");
      if (typeof m.hash !== "string" || !/^sha256:[0-9a-f]{64}$/.test(m.hash)) {
        msgs.push("manifest.hash must be sha256:<64 lowercase hex>");
      } else {
        const { hash, ...body } = m;
        const recomputed = "sha256:" + createHash("sha256").update(stableStringify(body)).digest("hex");
        check(id, msgs, hash === recomputed, "manifest.hash does not recompute over the manifest");
      }
    }
    const prov = t?.provenance;
    if (!prov || typeof prov !== "object") {
      msgs.push("provenance is required");
    } else {
      check(id, msgs, Array.isArray(prov.sources) && prov.sources.length > 0 &&
        prov.sources.every((x) => typeof x?.repository === "string" && !!x.repository &&
          typeof x?.license === "string" && !!x.license),
        "provenance.sources must be non-empty {repository, license} entries");
      check(id, msgs, ["pass", "fail", "pending"].includes(prov.lintVerdict),
        'provenance.lintVerdict must be "pass" | "fail" | "pending"');
      check(id, msgs, typeof prov.personalRecordsExcluded === "boolean",
        "provenance.personalRecordsExcluded must be boolean");
      check(id, msgs, t.classification !== "personal" || prov.personalRecordsExcluded === true,
        "personal templates must record personalRecordsExcluded=true");
    }
    if (msgs.length) errors.push({ id, errors: msgs });
  }
  return { checked: records.length, valid: errors.length === 0, errors };
}

/**
 * Commercial publishing gate (handoff §25: "The commercial publishing gate
 * must enforce synthetic-content disclosure"; §47 "Commercial variants
 * pass lint"). Pure check over existing record fields — no new schema:
 * a commercial template is publishable only when it validates (§16/§17,
 * hash recomputed), its provenance lint verdict is "pass", and personal
 * records are excluded. Anything else blocks with explicit reasons;
 * the gate never publishes anything itself (§51: no minting/publishing
 * without authorization — this only *evaluates* publishability).
 */
export function commercialPublishingGate(index, id, creatorSid) {
  const found = scopedRecords(index, creatorSid).find((t) => t.id === id);
  if (!found) {
    return { templateId: id, publishable: false, reasons: ["template not found in scope"] };
  }
  const reasons = [];
  if (found.classification !== "commercial") {
    reasons.push("publishing gate applies to commercial templates only");
  }
  const report = validateTemplates(index, creatorSid);
  for (const e of report.errors.filter((x) => x.id === id)) reasons.push(...e.errors);
  if (found.provenance?.lintVerdict !== "pass") {
    reasons.push("commercial variants must pass lint (provenance.lintVerdict must be \"pass\")");
  }
  if (found.provenance?.personalRecordsExcluded !== true) {
    reasons.push("personal records must be excluded for commercial publishing");
  }
  return { templateId: id, publishable: reasons.length === 0, reasons };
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
  let index = io.index ?? buildIndex(); // --index/env override applied after flag parsing
  try {
    if (argv[0] !== "template" || !argv[1]) {
      throw new CliError(`usage: sid template <search|get|list-divisions|provenance|rebuild-index> --creator-sid <sid> --json`, 2);
    }
    const command = argv[1];
    const { flags, positional } = parseFlags(argv.slice(2));
    const creatorSid = flags["creator-sid"] ?? "";
    if (!creatorSid) throw new CliError("--creator-sid is required", 2);
    if (!io.index) {
      const indexPath = flags.index ?? process.env.SID_TEMPLATE_INDEX;
      if (indexPath) index = loadIndexFile(indexPath);
    }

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
    } else if (command === "publishing-gate") {
      if (!positional[0]) throw new CliError("template publishing-gate requires an id", 2);
      result = commercialPublishingGate(index, positional[0], creatorSid);
      out(JSON.stringify(result) + "\n");
      return result.publishable ? 0 : 1;
    } else if (command === "validate") {
      result = validateTemplates(index, creatorSid);
      out(JSON.stringify(result) + "\n");
      return result.valid ? 0 : 1;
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
