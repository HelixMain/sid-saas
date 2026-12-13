import { describe, expect, it } from "vitest";
import { createBridge } from "./bridge.mjs";
import { EXAMPLE_CREATOR_SID } from "./fixtures.mjs";
import {
  buildIndex,
  getProvenance,
  getTemplate,
  listDivisions,
  runCli,
  searchTemplates,
  validateTemplates,
  commercialPublishingGate,
} from "./sid-template-library.mjs";

const SID = EXAMPLE_CREATOR_SID;
const index = buildIndex();

function capture(argv) {
  let out = "";
  let err = "";
  const code = runCli(argv, {
    out: (s) => { out += s; },
    err: (s) => { err += s; },
    index,
  });
  return { code, out: out ? JSON.parse(out) : undefined, err: err ? JSON.parse(err) : undefined };
}

describe("sid-template-library CLI (fixture-backed)", () => {
  it("searches Rust to the single approved template (summary shape)", () => {
    const res = searchTemplates(index, { query: "rust", creatorSid: SID });
    expect(res.total).toBe(1);
    expect(res.templates[0].id).toBe("example-rust-engineer");
    expect(res.templates[0].manifest).toBeUndefined();
    expect(res.templates[0].provenance).toBeUndefined();
  });

  it("scopes every operation to the tenant (default-deny)", () => {
    expect(searchTemplates(index, { query: "rust", creatorSid: "other" }).total).toBe(0);
    expect(listDivisions(index, "other")).toEqual({ divisions: [] });
    expect(() => getTemplate(index, "example-rust-engineer", "other")).toThrow("not found");
  });

  it("gets detail with manifest + provenance, and provenance alone", () => {
    const detail = getTemplate(index, "example-rust-engineer", SID);
    expect(detail.manifest.templateId).toBe("example-rust-engineer");
    expect(detail.provenance.lintVerdict).toBe("pass");
    expect(getProvenance(index, "example-rust-engineer", SID).provenance).toEqual(detail.provenance);
  });

  it("lists divisions sorted", () => {
    expect(listDivisions(index, SID)).toEqual({
      divisions: ["analytics", "engineering", "personal"],
    });
  });

  it("rebuilds the index deterministically", () => {
    const a = buildIndex();
    const b = buildIndex();
    expect(a).toEqual(b);
    expect(a.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it("runs argv end-to-end: search/get/list-divisions/provenance", () => {
    expect(capture(["template", "search", "--query", "rust", "--creator-sid", SID, "--json"])).toMatchObject({ code: 0 });
    const got = capture(["template", "get", "example-rust-engineer", "--creator-sid", SID, "--json"]);
    expect(got.code).toBe(0);
    expect(got.out.id).toBe("example-rust-engineer");
    expect(capture(["template", "list-divisions", "--creator-sid", SID, "--json"]).out.divisions).toEqual([
      "analytics", "engineering", "personal",
    ]);
    const prov = capture(["template", "provenance", "example-rust-engineer", "--creator-sid", SID, "--json"]);
    expect(prov.out.templateId).toBe("example-rust-engineer");
  });

  it("validate flags the EXAMPLE fixture placeholder hashes honestly", () => {
    const report = validateTemplates(index, SID);
    expect(report.checked).toBe(3);
    expect(report.valid).toBe(false);
    expect(report.errors.map((e) => e.id).sort()).toEqual([
      "example-data-analyst", "example-personal-companion", "example-rust-engineer",
    ]);
    const viaCli = capture(["template", "validate", "--creator-sid", SID, "--json"]);
    expect(viaCli.code).toBe(1);
    expect(viaCli.out.valid).toBe(false);
  });

  it("publishing gate blocks fixture templates (placeholder hashes) and unknown ids", () => {
    const gate = commercialPublishingGate(index, "example-rust-engineer", SID);
    expect(gate.publishable).toBe(false);
    expect(gate.reasons.join(" ")).toContain("manifest.hash");
    const missing = commercialPublishingGate(index, "nope", SID);
    expect(missing).toEqual({
      templateId: "nope", publishable: false, reasons: ["template not found in scope"],
    });
    const viaCli = capture([
      "template", "publishing-gate", "example-rust-engineer",
      "--creator-sid", SID, "--json",
    ]);
    expect(viaCli.code).toBe(1);
    expect(viaCli.out.publishable).toBe(false);
  });

  it("requires --creator-sid and reports unknown ids", () => {
    const missing = capture(["template", "search", "--json"]);
    expect(missing.code).toBe(2);
    expect(missing.err.error).toContain("--creator-sid");
    const unknown = capture(["template", "get", "nope", "--creator-sid", SID, "--json"]);
    expect(unknown.code).toBe(1);
    expect(unknown.err.error).toContain("not found");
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

describe("bridge end-to-end against the in-repo CLI (default SID_CLI_BIN)", () => {
  it("serves search and divisions from the fixture CLI", async () => {
    const listener = createBridge();
    const search = await call(listener, `/templates?q=rust&creator_sid=${SID}`);
    expect(search.status).toBe(200);
    expect(search.body.total).toBe(1);
    expect(search.body.templates[0].id).toBe("example-rust-engineer");

    const divisions = await call(listener, `/divisions?creator_sid=${SID}`);
    expect(divisions.status).toBe(200);
    expect(divisions.body.divisions).toEqual(["analytics", "engineering", "personal"]);

    const detail = await call(listener, `/templates/example-rust-engineer?creator_sid=${SID}`);
    expect(detail.status).toBe(200);
    expect(detail.body.provenance.lintVerdict).toBe("pass");
  });
});
