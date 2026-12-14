import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createBridge, parseScopes } from "./bridge.mjs";
import { createAuditLog } from "./audit.mjs";

function call(listener, path, method = "GET", extra = {}) {
  return new Promise((resolve, reject) => {
    const req = {
      url: path,
      method,
      headers: extra.headers ?? {},
      socket: extra.socket ?? { remoteAddress: "127.0.0.1" },
    };
    const res = {
      status: 0,
      headers: {},
      writeHead(status, headers) {
        this.status = status;
        this.headers = headers;
      },
      end(payload) {
        resolve({
          status: this.status,
          headers: this.headers,
          body: payload ? JSON.parse(payload) : undefined,
        });
      },
    };
    Promise.resolve(listener(req, res)).catch(reject);
  });
}

function bridgeWith(run) {
  return createBridge({ bin: "sid", run });
}

describe("library bridge (CLI fallback, read-only)", () => {
  it("routes search to the CLI with tenant scope", async () => {
    const calls = [];
    const listener = bridgeWith(async (argv) => {
      calls.push(argv);
      return JSON.stringify({ query: "rust", total: 0, templates: [] });
    });

    const res = await call(listener, "/templates?q=rust&creator_sid=c1");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
    expect(calls[0]).toEqual([
      "template",
      "search",
      "--query",
      "rust",
      "--creator-sid",
      "c1",
      "--json",
    ]);
  });

  it("routes template detail and divisions", async () => {
    const calls = [];
    const listener = bridgeWith(async (argv) => {
      calls.push(argv);
      if (argv[1] === "get") return JSON.stringify({ id: "t1" });
      return JSON.stringify({ divisions: ["engineering"] });
    });

    const detail = await call(listener, "/templates/t1?creator_sid=c1");
    expect(detail.status).toBe(200);
    expect(detail.body).toEqual({ id: "t1" });

    const divisions = await call(listener, "/divisions?creator_sid=c1");
    expect(divisions.body).toEqual({ divisions: ["engineering"] });
    expect(calls[1]).toEqual(["template", "list-divisions", "--creator-sid", "c1", "--json"]);
  });

  it("routes provenance to the CLI", async () => {
    const calls = [];
    const listener = bridgeWith(async (argv) => {
      calls.push(argv);
      return JSON.stringify({ templateId: "t1", provenance: { lintVerdict: "pass" } });
    });
    const res = await call(listener, "/templates/t1/provenance?creator_sid=c1");
    expect(res.status).toBe(200);
    expect(res.body.templateId).toBe("t1");
    expect(calls[0]).toEqual([
      "template", "provenance", "t1", "--creator-sid", "c1", "--json",
    ]);
  });

  it("routes the publishing gate to the CLI", async () => {
    const calls = [];
    const listener = bridgeWith(async (argv) => {
      calls.push(argv);
      return JSON.stringify({ templateId: "t1", publishable: false, reasons: ["lint"] });
    });
    const res = await call(listener, "/templates/t1/publishing-gate?creator_sid=c1");
    expect(res.status).toBe(200);
    expect(res.body.publishable).toBe(false);
    expect(calls[0]).toEqual([
      "template", "publishing-gate", "t1", "--creator-sid", "c1", "--json",
    ]);
  });

  it("rejects requests without creator_sid", async () => {
    const listener = bridgeWith(async () => "{}");
    const res = await call(listener, "/templates?q=rust");
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("creator_sid");
  });

  it("rejects non-GET methods (read-only)", async () => {
    const listener = bridgeWith(async () => "{}");
    const res = await call(listener, "/templates?creator_sid=c1", "POST");
    expect(res.status).toBe(405);
    expect(res.body.error).toContain("read-only");
  });

  it("returns 404 for unknown routes", async () => {
    const listener = bridgeWith(async () => "{}");
    const res = await call(listener, "/nope?creator_sid=c1");
    expect(res.status).toBe(404);
    expect(res.body.error).toContain("no route");
  });

  it("returns 502 when the CLI fails", async () => {
    const listener = bridgeWith(async () => {
      throw new Error("sid CLI crashed");
    });
    const res = await call(listener, "/templates?creator_sid=c1");
    expect(res.status).toBe(502);
    expect(res.body.error).toContain("sid CLI crashed");
  });

  it("sets a no-store JSON content type", async () => {
    const listener = bridgeWith(async () => "{}");
    const res = await call(listener, "/divisions?creator_sid=c1");
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("library bridge access control (cross-tenant read)", () => {
  const remote = { socket: { remoteAddress: "203.0.113.7" } };

  it("refuses a non-loopback peer when no token is configured", async () => {
    let ran = false;
    const listener = createBridge({
      bin: "sid",
      run: async () => {
        ran = true;
        return JSON.stringify({ templates: [] });
      },
    });
    const res = await call(listener, "/templates?creator_sid=victim-tenant", "GET", remote);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/SID_BRIDGE_TOKEN/);
    expect(ran).toBe(false);
  });

  it("accepts a non-loopback peer with the configured bearer token", async () => {
    const calls = [];
    const listener = createBridge({
      bin: "sid",
      token: "bridge-token-not-a-real-secret",
      run: async (argv) => {
        calls.push(argv);
        return JSON.stringify({ templates: [] });
      },
    });
    const res = await call(listener, "/templates?creator_sid=c1", "GET", {
      ...remote,
      headers: { authorization: "Bearer bridge-token-not-a-real-secret" },
    });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  it("refuses a wrong token", async () => {
    const listener = createBridge({
      bin: "sid",
      token: "bridge-token-not-a-real-secret",
      run: async () => JSON.stringify({ templates: [] }),
    });
    const res = await call(listener, "/templates?creator_sid=c1", "GET", {
      ...remote,
      headers: { authorization: "Bearer not-the-token" },
    });
    expect(res.status).toBe(401);
  });

  it("requires the token on loopback too once one is configured", async () => {
    const listener = createBridge({
      bin: "sid",
      token: "bridge-token-not-a-real-secret",
      run: async () => JSON.stringify({ templates: [] }),
    });
    const res = await call(listener, "/templates?creator_sid=c1");
    expect(res.status).toBe(401);
  });

  it("keeps loopback development unauthenticated by default", async () => {
    const listener = createBridge({
      bin: "sid",
      run: async () => JSON.stringify({ templates: [] }),
    });
    const res = await call(listener, "/templates?creator_sid=c1");
    expect(res.status).toBe(200);
  });
});

describe("bridge tenant scoping (§13)", () => {
  const TOKEN_A = "scoped-token-tenant-a-not-a-real-secret";
  const TOKEN_B = "scoped-token-tenant-b-not-a-real-secret";
  const scopes = { [TOKEN_A]: ["sid_creator-a"], [TOKEN_B]: ["sid_creator-b"] };

  function scopedBridge(calls = []) {
    return createBridge({
      bin: "sid",
      scopes,
      run: async (argv) => {
        calls.push(argv);
        return JSON.stringify({ templates: [], argv });
      },
    });
  }

  it("a scoped token reads the tenant it is scoped to", async () => {
    const calls = [];
    const res = await call(scopedBridge(calls), "/templates?creator_sid=sid_creator-a", "GET", {
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("sid_creator-a");
  });

  it("creator_sid spoofing is refused before the CLI runs and returns no data", async () => {
    const calls = [];
    const res = await call(scopedBridge(calls), "/templates?creator_sid=sid_creator-b", "GET", {
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toContain("not scoped to tenant sid_creator-b");
    expect(calls).toHaveLength(0);
    expect(res.body.templates).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(TOKEN_A);
  });

  it("a token from another tenant is refused on a detail route too", async () => {
    const calls = [];
    const res = await call(
      scopedBridge(calls),
      "/templates/t1/provenance?creator_sid=sid_creator-b",
      "GET",
      { headers: { authorization: `Bearer ${TOKEN_A}` } },
    );
    expect(res.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("an unknown token is refused even when the tenant exists", async () => {
    const res = await call(
      scopedBridge(),
      "/templates?creator_sid=sid_creator-a",
      "GET",
      { headers: { authorization: "Bearer not-a-scoped-token" } },
    );
    expect(res.status).toBe(401);
  });

  it("a write method on a read route is refused without touching the CLI", async () => {
    const calls = [];
    const res = await call(scopedBridge(calls), "/templates/t1?creator_sid=sid_creator-a", "POST", {
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(405);
    expect(res.body.error).toContain("GET only");
    expect(calls).toHaveLength(0);
  });

  it("an unscoped single token still reads every tenant (named gap, not a surprise)", async () => {
    const calls = [];
    const listener = createBridge({
      bin: "sid",
      token: "single-shared-token-not-a-real-secret",
      run: async (argv) => {
        calls.push(argv);
        return JSON.stringify({ templates: [] });
      },
    });
    const res = await call(listener, "/templates?creator_sid=sid_creator-b", "GET", {
      headers: { authorization: "Bearer single-shared-token-not-a-real-secret" },
    });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  it("a malformed scope map refuses to start instead of falling back", () => {
    expect(() => parseScopes("{not json")).toThrow(/SID_BRIDGE_TOKEN_SCOPES must be JSON/);
    expect(() => parseScopes(JSON.stringify({ "": ["sid_a"] }))).toThrow(/entry 1/);
    expect(() => parseScopes(JSON.stringify({ tok: [] }))).toThrow(/at least one creator_sid/);
    const err = (() => {
      try {
        parseScopes(JSON.stringify({ tok: [] }));
      } catch (e) {
        return e.message;
      }
      return "";
    })();
    expect(err).not.toContain("tok");
  });
});

describe("bridge decision log (§13)", () => {
  const TOKEN = "audit-bridge-token-not-a-real-secret";
  const scopes = { [TOKEN]: ["sid_creator-a"] };

  function withLog(runWith) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sid-bridge-audit-"));
    const file = path.join(dir, "decisions.jsonl");
    const audit = createAuditLog({ path: file });
    const listener = createBridge({
      bin: "sid",
      scopes,
      audit,
      run: async (argv) => JSON.stringify({ templates: [], argv }),
    });
    return { listener, file, runWith };
  }

  function entries(file) {
    return fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
  }

  it("records one allow with the tenant, and never the token", async () => {
    const { listener, file } = withLog();
    const res = await call(listener, "/templates?creator_sid=sid_creator-a", "GET", {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(res.status).toBe(200);
    const log = entries(file);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      seq: 1,
      decision: "allow",
      code: "read.allowed",
      tenant: "sid_creator-a",
    });
    expect(fs.readFileSync(file, "utf8")).not.toContain(TOKEN);
  });

  it("a refused token leaves exactly one entry with no secret text", async () => {
    const { listener, file } = withLog();
    const res = await call(listener, "/templates?creator_sid=sid_creator-a", "GET", {
      headers: { authorization: "Bearer not-a-real-bridge-token" },
    });
    expect(res.status).toBe(401);
    const log = entries(file);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ decision: "refuse", code: "unauthorized.token" });
    const text = fs.readFileSync(file, "utf8");
    expect(text).not.toContain("not-a-real-bridge-token");
    expect(text).not.toContain(TOKEN);
  });

  it("a tenant-scope refusal records the tenant it tried to reach", async () => {
    const { listener, file } = withLog();
    const res = await call(listener, "/templates?creator_sid=sid_creator-b", "GET", {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(res.status).toBe(403);
    const log = entries(file);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      decision: "refuse",
      code: "unauthorized.tenant-scope",
      tenant: "sid_creator-b",
    });
  });

  it("refuses the request when the log cannot be written", async () => {
    const calls = [];
    const listener = createBridge({
      bin: "sid",
      scopes,
      audit: createAuditLog({ path: path.join(os.tmpdir(), "no-such-dir-xyz", "a.jsonl") }),
      run: async (argv) => {
        calls.push(argv);
        return JSON.stringify({ templates: [] });
      },
    });
    const res = await call(listener, "/templates?creator_sid=sid_creator-a", "GET", {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(res.status).toBe(503);
    expect(res.body.error).toContain("audit log unavailable");
    expect(calls).toHaveLength(0);
  });

  it("the listing is owner-only and returns the recorded decisions", async () => {
    const { listener, file } = withLog();
    const anonymous = await call(listener, "/audit");
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.entries).toBeUndefined();

    await call(listener, "/templates?creator_sid=sid_creator-a", "GET", {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    const owner = await call(listener, "/audit", "GET", {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(owner.status).toBe(200);
    // The anonymous probe was itself a decision, so it is in the log too.
    expect(owner.body.count).toBe(2);
    expect(entries(file).map((e) => e.code)).toEqual([
      "unauthorized.token",
      "read.allowed",
      "audit.read",
    ]);
  });

  it("in local no-token mode the listing is still owner-only", async () => {
    const listener = createBridge({
      bin: "sid",
      run: async () => JSON.stringify({ templates: [] }),
    });
    const res = await call(listener, "/audit");
    expect(res.status).toBe(403);
    expect(res.body.error).toContain("requires a bridge bearer token");
    expect(res.body.entries).toBeUndefined();
  });

  it("sequence numbers continue across a restart of the bridge", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sid-bridge-audit-"));
    const file = path.join(dir, "decisions.jsonl");
    const once = async () => {
      const listener = createBridge({
        bin: "sid",
        scopes,
        audit: createAuditLog({ path: file }),
        run: async () => JSON.stringify({ divisions: [] }),
      });
      await call(listener, "/divisions?creator_sid=sid_creator-a", "GET", {
        headers: { authorization: `Bearer ${TOKEN}` },
      });
    };
    await once();
    await once();
    expect(entries(file).map((e) => e.seq)).toEqual([1, 2]);
  });
});
