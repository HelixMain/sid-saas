import { describe, expect, it, vi } from "vitest";
import { HttpLibraryClient } from "./httpLibraryClient";
import { loadConfig, makeClient } from "./config";

describe("HttpLibraryClient", () => {
  it("sends creator_sid scope on every request", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ query: "x", total: 0, templates: [] }), { status: 200 }),
    ) as unknown as typeof fetch;

    const client = new HttpLibraryClient("http://library.test/", fetchMock);
    await client.search({ query: "x", creatorSid: "creator-1" });
    await client.get("t1", "creator-1");
    await client.divisions("creator-1");

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const urls = (fetchMock as unknown as { mock: { calls: [string][] } }).mock.calls.map(
      ([u]) => new URL(u),
    );
    for (const u of urls) {
      expect(u.searchParams.get("creator_sid")).toBe("creator-1");
    }
    expect(urls[0].pathname).toBe("/templates");
    expect(urls[0].searchParams.get("q")).toBe("x");
    expect(urls[1].pathname).toBe("/templates/t1");
    expect(urls[2].pathname).toBe("/divisions");
  });

  it("refuses to call the API without a tenant scope", async () => {
    const client = new HttpLibraryClient("http://library.test/", vi.fn() as unknown as typeof fetch);
    await expect(client.search({ creatorSid: "" })).rejects.toThrow("creator_sid scope is required");
  });

  it("turns non-2xx responses into errors", async () => {
    const fetchMock = vi.fn(async () => new Response("nope", { status: 503 })) as unknown as typeof fetch;
    const client = new HttpLibraryClient("http://library.test/", fetchMock);
    await expect(client.get("t1", "creator-1")).rejects.toThrow("library API 503");
  });
});

describe("config", () => {
  it("defaults to fixture mode", () => {
    const config = loadConfig({});
    expect(config.mode).toBe("fixture");
    expect(makeClient(config)).toBeDefined();
  });

  it("requires an API base in http mode", () => {
    const config = loadConfig({ VITE_SID_LIBRARY_MODE: "http" });
    expect(() => makeClient(config)).toThrow("VITE_SID_LIBRARY_API_BASE");
  });

  it("rejects unknown modes", () => {
    expect(() => loadConfig({ VITE_SID_LIBRARY_MODE: "bogus" })).toThrow("unknown");
  });
});
