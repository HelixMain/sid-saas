import { describe, expect, it } from "vitest";
import { EXAMPLE_CREATOR_SID, FixtureLibraryClient } from "./fixtureLibraryClient";

const client = new FixtureLibraryClient();

describe("FixtureLibraryClient (EXAMPLE data)", () => {
  it("searching rust returns the single rust template with provenance", async () => {
    const res = await client.search({ query: "rust", creatorSid: EXAMPLE_CREATOR_SID });
    expect(res.total).toBe(1);
    expect(res.templates[0].id).toBe("example-rust-engineer");
    const detail = await client.get(res.templates[0].id, EXAMPLE_CREATOR_SID);
    expect(detail.provenance.sources.length).toBeGreaterThan(0);
    expect(detail.provenance.sources[0].license).toBe("MIT");
    expect(detail.provenance.lintVerdict).toBe("pass");
  });

  it("rejects a different tenant by default (cross-tenant access denied)", async () => {
    const res = await client.search({ query: "", creatorSid: "some-other-creator" });
    expect(res.total).toBe(0);
    await expect(client.get("example-rust-engineer", "some-other-creator")).rejects.toThrow(
      "template not found",
    );
    expect(await client.divisions("some-other-creator")).toEqual([]);
  });

  it("filters by classification and division", async () => {
    const personal = await client.search({
      classification: "personal",
      creatorSid: EXAMPLE_CREATOR_SID,
    });
    expect(personal.templates.map((t) => t.id)).toEqual(["example-personal-companion"]);

    const engineering = await client.search({
      division: "engineering",
      creatorSid: EXAMPLE_CREATOR_SID,
    });
    expect(engineering.templates.map((t) => t.id)).toEqual(["example-rust-engineer"]);
  });

  it("lists divisions sorted", async () => {
    expect(await client.divisions(EXAMPLE_CREATOR_SID)).toEqual([
      "analytics",
      "engineering",
      "personal",
    ]);
  });
});
