import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

/**
 * Tenant/config discipline (§12/§13): the client config holds scope references
 * (mode, API base, creator SID) and never a credential. A secret placed in the
 * environment is not copied into the config, so it cannot leak through the
 * client or a rendered page.
 */
describe("library config holds references only", () => {
  const CREDENTIAL_SHAPED = /(token|secret|password|passwd|api[_-]?key|credential|bearer)/i;

  it("returns exactly the scope fields", () => {
    const config = loadConfig({
      VITE_SID_LIBRARY_MODE: "http",
      VITE_SID_LIBRARY_API_BASE: "http://127.0.0.1:8787",
      VITE_SID_CREATOR_SID: "sid:example",
    });
    expect(Object.keys(config).sort()).toEqual(["apiBase", "creatorSid", "mode"]);
    expect(config.creatorSid).toBe("sid:example");
  });

  it("never copies a credential from the environment", () => {
    const config = loadConfig({
      VITE_SID_LIBRARY_MODE: "http",
      VITE_SID_LIBRARY_API_BASE: "http://127.0.0.1:8787",
      VITE_SID_CREATOR_SID: "sid:example",
      VITE_SID_SERVICE_TOKEN: "secret-value-that-must-not-copy",
      SID_BRIDGE_TOKEN: "another-secret",
      VITE_SID_API_KEY: "sk-live-should-not-appear",
    });
    const serialised = JSON.stringify(config);
    expect(serialised).not.toContain("secret-value-that-must-not-copy");
    expect(serialised).not.toContain("another-secret");
    expect(serialised).not.toContain("sk-live-should-not-appear");
    for (const key of Object.keys(config)) {
      expect(key).not.toMatch(CREDENTIAL_SHAPED);
    }
  });

  it("keeps the default mode read-only (fixture)", () => {
    expect(loadConfig({}).mode).toBe("fixture");
  });
});
