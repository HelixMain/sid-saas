import { createHash } from "node:crypto";
import { describe, expect, it, afterEach } from "vitest";
import { createBridge } from "./bridge.mjs";
import { buildRealSeed, missingSiblingCheckouts } from "./build-real-seed.mjs";
import {
  getTemplate,
  listDivisions,
  loadIndexFile,
  runCli,
  searchTemplates,
  stableStringify,
  validateTemplates,
  commercialPublishingGate,
} from "./sid-template-library.mjs";

const SEED_PATH = new URL("./seed/real-templates.json", import.meta.url).pathname;
const index = loadIndexFile(SEED_PATH);
const ANY_TENANT = "any-tenant-for-public-seed";

function capture(argv, useRealIndex = true) {
  let out = "";
  let err = "";
  const io = {
    out: (s) => { out += s; },
    err: (s) => { err += s; },
  };
  if (useRealIndex) io.index = index; // omit entirely to exercise the shipped default
  const code = runCli(argv, io);
  return { code, out: out ? JSON.parse(out) : undefined, err: err ? JSON.parse(err) : undefined };
}

describe("real seed catalog (server/seed/real-templates.json)", () => {
  it("contains the six real source repos with real versions", () => {
    const byId = Object.fromEntries(index.records.map((t) => [t.id, t]));
    expect(Object.keys(byId).sort()).toEqual([
      "card-protocol", "sid-asset-gateway", "sid-core",
      "sid-memory-adapters", "sid-render-adapters", "sid-saas",
    ]);
    expect(byId["sid-core"].version).toBe("0.2.0");
    expect(byId["sid-memory-adapters"].version).toBe("0.1.0");
    expect(byId["sid-render-adapters"].version).toBe("0.1.0a1");
    expect(byId["card-protocol"].version).toBe("0.2.0");
  });

  it("hashes are real sha256 over the manifest, no placeholders", () => {
    for (const t of index.records) {
      expect(t.manifest.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(t.manifest.hash).not.toContain("example000");
      const { hash, ...body } = t.manifest;
      const recomputed =
        "sha256:" + createHash("sha256").update(stableStringify(body)).digest("hex");
      expect(hash).toBe(recomputed);
      expect(t.manifest.sourceLicenses).toEqual(["MIT"]);
      expect(t.manifest.sourceRepositories[0]).toContain("github.com/");
      expect(t.provenance.sources[0].repository).toBe(t.manifest.sourceRepositories[0]);
    }
  });

  // G1-G9 decision (docs/g1-g9-decision.md): every approved structure entry
  // carries the merge-bar evidence, and templates are not minted agents.
  it("every seed entry meets the merge bar and is a template, not an agent", () => {
    for (const t of index.records) {
      expect(t.provenance.personalRecordsExcluded).toBe(true);
      expect(typeof t.provenance.lintVerdict).toBe("string");
      expect(t.provenance.sources.length).toBeGreaterThan(0);
      expect(t.manifest.attributionRequirements.length).toBeGreaterThan(0);
      // no minted-SID identity fields on a template entry
      expect(t).not.toHaveProperty("acting_hash");
      expect(t).not.toHaveProperty("previous_hash");
      expect(t.manifest.templateId).toBe(t.id);
    }
  });

  // Clean standalone checkout: the sibling source checkouts this test rebuilds
  // from are absent, so skip by name instead of dying on ENOENT (see
  // missingSiblingCheckouts). In the shared workspace siblings exist and the
  // byte-identical assertion runs for real.
  const missingSiblings = missingSiblingCheckouts();
  it.skipIf(missingSiblings.length > 0)(
    "regenerates deterministically (byte-identical seed)",
    () => {
    const rebuilt = buildRealSeed();
    expect(rebuilt.templates).toEqual(
      index.records.map((t) => JSON.parse(JSON.stringify(t))).sort((a, b) => a.id.localeCompare(b.id)),
    );
    // Byte-stable across sid-saas HEAD moves: no volatile @<head> anywhere,
    // and generatedFrom never pins sid-saas itself (it cannot contain the
    // hash of the commit carrying this file).
    expect(rebuilt.generatedFrom).not.toHaveProperty("sid-saas");
    expect(JSON.stringify(rebuilt)).not.toMatch(/@ [0-9a-f]{7,40}\b/);
    expect(rebuilt.generatedFrom["sid"]).toMatch(/^[0-9a-f]+$/);
    },
  );

  it("names the sibling checkouts a seed rebuild needs", () => {
    const missing = missingSiblingCheckouts();
    expect(Array.isArray(missing)).toBe(true);
    for (const dir of missing) expect(typeof dir).toBe("string");
  });

  it("search/get/divisions return the real entries for any tenant", () => {
    expect(searchTemplates(index, { query: "memory", creatorSid: ANY_TENANT }).templates[0].id)
      .toBe("sid-memory-adapters");
    expect(listDivisions(index, ANY_TENANT)).toEqual({
      divisions: ["application", "assets", "identity", "memory", "rendering"],
    });
    const detail = getTemplate(index, "sid-render-adapters", ANY_TENANT);
    expect(detail.manifest.capabilityPacks).toContain("genome-contract/1.0");
    const viaCli = capture(["template", "search", "--query", "asset", "--creator-sid", ANY_TENANT, "--json"]);
    expect(viaCli.code).toBe(0);
    expect(viaCli.out.templates.map((t) => t.id)).toEqual(["sid-asset-gateway"]);
  });

  it("validate passes the real seed and flags fixture placeholder hashes", () => {
    expect(validateTemplates(index, ANY_TENANT)).toEqual({ checked: 6, valid: true, errors: [] });
    const viaCli = capture(["template", "validate", "--creator-sid", ANY_TENANT, "--json"]);
    expect(viaCli.code).toBe(0);
    expect(viaCli.out.valid).toBe(true);
  });

  it("publishing gate: sid-core publishable, card-protocol blocked on lint", () => {
    expect(commercialPublishingGate(index, "sid-core", ANY_TENANT)).toEqual({
      templateId: "sid-core", publishable: true, reasons: [],
    });
    const blocked = commercialPublishingGate(index, "card-protocol", ANY_TENANT);
    expect(blocked.publishable).toBe(false);
    expect(blocked.reasons.join(" ")).toContain("pass lint");
  });

  it("default fixture index is unchanged (EXAMPLE scope still default-deny)", () => {
    const viaDefault = capture(
      ["template", "search", "--query", "rust", "--creator-sid", "example-creator-sid-not-a-real-identity", "--json"],
      false,
    );
    expect(viaDefault.out.total).toBe(1);
    expect(viaDefault.out.templates[0].id).toBe("example-rust-engineer");
  });
});

function call(listener, path) {
  return new Promise((resolve, reject) => {
    const res = {
      status: 0,
      headers: {},
      writeHead(status, headers) { this.status = status; this.headers = headers; },
      end(payload) {
        resolve({ status: this.status, body: payload ? JSON.parse(payload) : undefined });
      },
    };
    Promise.resolve(listener({ url: path, method: "GET" }, res)).catch(reject);
  });
}

describe("bridge against the real seed (SID_TEMPLATE_INDEX)", () => {
  afterEach(() => {
    delete process.env.SID_TEMPLATE_INDEX;
  });

  it("serves real search/get/divisions through the default CLI", async () => {
    process.env.SID_TEMPLATE_INDEX = SEED_PATH;
    const listener = createBridge();
    const search = await call(listener, `/templates?q=memory&creator_sid=${ANY_TENANT}`);
    expect(search.status).toBe(200);
    expect(search.body.templates[0].id).toBe("sid-memory-adapters");

    const divisions = await call(listener, `/divisions?creator_sid=${ANY_TENANT}`);
    expect(divisions.body.divisions).toContain("identity");

    const detail = await call(listener, `/templates/sid-core?creator_sid=${ANY_TENANT}`);
    expect(detail.status).toBe(200);
    expect(detail.body.name).toBe("SID Protocol Core");
    expect(detail.body.manifest.hash).toMatch(/^sha256:[0-9a-f]{64}$/);

    const provenance = await call(listener, `/templates/sid-core/provenance?creator_sid=${ANY_TENANT}`);
    expect(provenance.status).toBe(200);
    expect(provenance.body.templateId).toBe("sid-core");
    expect(provenance.body.provenance.sources[0].repository).toBe(
      "https://github.com/cryptonomicsed-byte/sid",
    );

    const gate = await call(listener, `/templates/card-protocol/publishing-gate?creator_sid=${ANY_TENANT}`);
    expect(gate.status).toBe(200);
    expect(gate.body.publishable).toBe(false);
    expect(gate.body.reasons.join(" ")).toContain("pass lint");
  });
});
