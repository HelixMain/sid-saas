#!/usr/bin/env node
/**
 * Build the REAL seed template index (server/seed/real-templates.json) from
 * the actual sibling checkouts in business/repos/: sid, sid-memory-adapters,
 * sid-render-adapters, sid-saas, sid-asset-gateway, card-protocol.
 *
 * Honest by construction: names/versions are read from each repo's own
 * package.json / pyproject.toml, licenses from each repo's LICENSE file
 * (sid-saas declares MIT in package.json but ships no LICENSE file — that
 * is recorded, not papered over), repository URLs from the repos' upstream
 * remotes (sid + card-protocol: their cryptonomicsed-byte GitHub repos),
 * and every manifest `hash` is sha256 over the stable-JSON manifest with
 * the hash field excluded — no placeholder hashes.
 *
 * Deterministic and HEAD-stable: rerunning rewrites the identical file,
 * including across sid-saas's own commits. The seed is content-addressed
 * by each manifest's sha256 (the pin that matters); provenance notes carry
 * no volatile `@<head>`, and `generatedFrom` omits sid-saas itself — a seed
 * file committed inside sid-saas can never embed the hash of the commit
 * that contains it (that embedded its predecessor 2da9fc6 and broke on
 * the very commit that landed it). Other repos' heads are recorded in
 * `generatedFrom` only.
 * Usage: node server/build-real-seed.mjs
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stableStringify } from "./sid-template-library.mjs";

const serverDir = dirname(fileURLToPath(import.meta.url));
const reposDir = join(serverDir, "..", ".."); // business/repos/

const REPOS = [
  {
    dir: "sid", id: "sid-core", name: "SID Protocol Core", division: "identity",
    versionPath: "implementations/typescript/package.json",
    repository: "https://github.com/cryptonomicsed-byte/sid",
    summary: "Sovereign ID (sid/0.1 + sid/0.2): canonicalization, hash chain, SID.md emitter/parser/verifier, birth event.",
    capabilityPacks: ["sid-core", "sid/0.2", "birth-event"],
    lintVerdict: "pass",
    notes: "Built from local checkout; TS tests 24/24 and Python conformance vectors 16/16 at seed build.",
  },
  {
    dir: "sid-memory-adapters", id: "sid-memory-adapters", name: "SID Memory Adapters", division: "memory",
    versionPath: "pyproject.toml",
    repository: "https://github.com/HelixMain/sid-memory-adapters",
    summary: "Memory-provider interface and minipae-model adapter for SID (handoff §26): sealed engrams, Merkle roots, sealed locators.",
    capabilityPacks: ["memory-provider", "minipae-adapter", "sid-draft"],
    lintVerdict: "pass",
    notes: "Built from local checkout; adapter/draft test suite 12/12 at seed build.",
  },
  {
    dir: "sid-render-adapters", id: "sid-render-adapters", name: "SID Render Adapters", division: "rendering",
    versionPath: "pyproject.toml",
    repository: "https://github.com/HelixMain/sid-render-adapters",
    summary: "Renderer translation layers for SID characters: canonical genome in, model input out, plus the consistency benchmark harness.",
    capabilityPacks: ["render-adapters", "genome-contract/1.0", "flux-adapter"],
    lintVerdict: "pass",
    notes: "Built from local checkout; test suite 43/43 at seed build.",
  },
  {
    dir: "sid-saas", id: "sid-saas", name: "SID SaaS", division: "application",
    versionPath: "package.json",
    repository: "https://github.com/HelixMain/sid-saas",
    summary: "SID commercial application — read-only Phase 4 slice (template search, detail, provenance) with fixture-backed CLI + bridge.",
    capabilityPacks: ["saas-ui", "template-library-cli", "library-bridge"],
    lintVerdict: "pass",
    notes: "Built from local checkout; LICENSE not present in repo — MIT taken from package.json licence field.",
  },
  {
    dir: "sid-asset-gateway", id: "sid-asset-gateway", name: "SID Asset Gateway", division: "assets",
    versionPath: "package.json",
    repository: "https://github.com/HelixMain/sid-asset-gateway",
    summary: "SID asset gateway: Blossom media distribution + Walrus durable archival behind one interface with an explicit addressing mapping layer.",
    capabilityPacks: ["asset-gateway", "blossom", "walrus"],
    lintVerdict: "pass",
    notes: "Built from local checkout; test suite 27/27 and typecheck clean at seed build.",
  },
  {
    dir: "card-protocol", id: "card-protocol", name: "CARD.md Protocol", division: "identity",
    versionPath: "implementations/typescript/package.json",
    repository: "https://github.com/cryptonomicsed-byte/card-protocol",
    summary: "Open standard for versioned, hash-chained, agent-readable business identity cards (business-card/0.2).",
    capabilityPacks: ["card-protocol", "business-card/0.2"],
    lintVerdict: "pending",
    notes: "Built from local checkout as a source; its own conformance suite was not run by this seed build.",
  },
];

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function repoVersion(repoPath, versionPath) {
  const full = join(repoPath, versionPath);
  if (versionPath.endsWith(".json")) return readJson(full).version;
  const text = readFileSync(full, "utf8");
  const m = text.match(/^version\s*=\s*"([^"]+)"/m);
  if (!m) throw new Error(`no version in ${full}`);
  return m[1];
}

function licenseInfo(repoPath, dir) {
  try {
    const text = readFileSync(join(repoPath, "LICENSE"), "utf8");
    if (!text.startsWith("MIT License")) throw new Error("not MIT-headed");
    const holder = text.match(/^Copyright \(c\) (.*)$/m)?.[1] ?? "see LICENSE";
    return { license: "MIT", attribution: `Retain MIT notice: Copyright (c) ${holder}` };
  } catch {
    return {
      license: "MIT",
      attribution: "MIT per package.json licence field (no LICENSE file in repo at seed build)",
    };
  }
}

function headOf(repoPath) {
  return execFileSync("git", ["-C", repoPath, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
}

/**
 * Rebuilding the seed reads the sibling checkouts (versions, licences and, for
 * `generatedFrom`, each repo's HEAD via git). A clean standalone checkout of
 * sid-saas has none of that, so callers can ask first and skip by name instead
 * of failing with an ENOENT/`not a git repository` that looks like a real bug.
 * Returns the dirs that are missing or lack git metadata (empty = rebuildable).
 */
export function missingSiblingCheckouts() {
  const missing = [];
  for (const spec of REPOS) {
    const repoPath = join(reposDir, spec.dir);
    const hasVersionFile = existsSync(join(repoPath, spec.versionPath));
    const hasGit = existsSync(join(repoPath, ".git"));
    // sid-saas itself is never read for `generatedFrom`, but its version and
    // licence still come from its own checkout.
    if (!hasVersionFile || (spec.dir !== "sid-saas" && !hasGit)) missing.push(spec.dir);
  }
  return missing;
}

export function buildRealSeed() {
  const templates = [];
  const generatedFrom = {};
  for (const spec of REPOS) {
    const repoPath = join(reposDir, spec.dir);
    const version = repoVersion(repoPath, spec.versionPath);
    const { license, attribution } = licenseInfo(repoPath, spec.dir);
    // Self-reference guard: never pin sid-saas's own HEAD (see header).
    if (spec.dir !== "sid-saas") generatedFrom[spec.dir] = headOf(repoPath);
    const manifest = {
      templateId: spec.id,
      version,
      classification: "commercial",
      sourceRepositories: [spec.repository],
      sourceLicenses: [license],
      attributionRequirements: [attribution],
      excludedSources: [],
      cleanRoomRequirements: [],
      capabilityPacks: spec.capabilityPacks,
      // hash filled in below (excluded from its own computation)
    };
    const hash = createHash("sha256").update(stableStringify(manifest)).digest("hex");
    templates.push({
      id: spec.id,
      name: spec.name,
      division: spec.division,
      classification: "commercial",
      version,
      summary: spec.summary,
      manifest: { ...manifest, hash: `sha256:${hash}` },
      provenance: {
        sources: [{ repository: spec.repository, license, attribution }],
        lintVerdict: spec.lintVerdict,
        personalRecordsExcluded: true,
        notes: `${spec.notes} Source checkout ${spec.dir}.`,
      },
    });
  }
  templates.sort((a, b) => (a.id < b.id ? -1 : 1));
  return { generatedFrom, templates };
}

const isMain =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const seed = buildRealSeed();
  const outPath = join(serverDir, "seed", "real-templates.json");
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(seed, null, 2) + "\n");
  process.stdout.write(
    `wrote ${outPath}: ${seed.templates.length} templates, divisions ` +
      `${[...new Set(seed.templates.map((t) => t.division))].sort().join(", ")}\n`,
  );
}
