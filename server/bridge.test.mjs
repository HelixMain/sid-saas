import { describe, expect, it } from "vitest";
import { createBridge, parseScopes } from "./bridge.mjs";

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
