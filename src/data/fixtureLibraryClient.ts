import type {
  Classification,
  LibraryClient,
  SearchParams,
  SearchResult,
  TemplateDetail,
} from "../domain/types";

/**
 * EXAMPLE fixture data — not production library records.
 *
 * The sid-template-library repository does not exist yet (verified on
 * 2026-12-07), so the skeleton runs against clearly-labelled example records
 * until the real API/CLI is up. The Rust record mirrors the handoff's §21
 * acceptance shape ("searching Rust returns the single approved Rust template
 * with provenance") without asserting any real inventory.
 */

export const EXAMPLE_CREATOR_SID = "example-creator-sid-not-a-real-identity";

const fixtures: TemplateDetail[] = [
  {
    id: "example-rust-engineer",
    name: "Example Rust Engineer",
    division: "engineering",
    classification: "commercial",
    version: "0.1.0",
    summary: "EXAMPLE record: backend service engineering persona.",
    manifest: {
      templateId: "example-rust-engineer",
      version: "0.1.0",
      hash: "sha256:example0000000000000000000000000000000000000000000000000000000000000",
      classification: "commercial",
      sourceRepositories: ["https://example.invalid/sid-fixture-sources"],
      sourceLicenses: ["MIT"],
      attributionRequirements: ["EXAMPLE: retain MIT notice"],
      excludedSources: ["EXAMPLE: unlicensed source X"],
      cleanRoomRequirements: ["EXAMPLE: rewrite of flagged passage"],
      capabilityPacks: ["engineering-core"],
    },
    provenance: {
      sources: [
        {
          repository: "https://example.invalid/sid-fixture-sources",
          license: "MIT",
          attribution: "EXAMPLE attribution line",
        },
      ],
      lintVerdict: "pass",
      personalRecordsExcluded: true,
      notes: "EXAMPLE provenance record.",
    },
  },
  {
    id: "example-data-analyst",
    name: "Example Data Analyst",
    division: "analytics",
    classification: "commercial",
    version: "0.1.0",
    summary: "EXAMPLE record: analytics and reporting persona.",
    manifest: {
      templateId: "example-data-analyst",
      version: "0.1.0",
      hash: "sha256:example0000000000000000000000000000000000000000000000000000000000001",
      classification: "commercial",
      sourceRepositories: ["https://example.invalid/sid-fixture-sources"],
      sourceLicenses: ["Apache-2.0"],
      attributionRequirements: ["EXAMPLE: retain Apache notice"],
      excludedSources: [],
      cleanRoomRequirements: [],
      capabilityPacks: ["analytics-core"],
    },
    provenance: {
      sources: [
        {
          repository: "https://example.invalid/sid-fixture-sources",
          license: "Apache-2.0",
        },
      ],
      lintVerdict: "pass",
      personalRecordsExcluded: true,
    },
  },
  {
    id: "example-personal-companion",
    name: "Example Personal Companion",
    division: "personal",
    classification: "personal",
    version: "0.1.0",
    summary: "EXAMPLE record: personal-only template, never in a commercial build.",
    manifest: {
      templateId: "example-personal-companion",
      version: "0.1.0",
      hash: "sha256:example0000000000000000000000000000000000000000000000000000000000002",
      classification: "personal",
      sourceRepositories: ["https://example.invalid/sid-fixture-sources"],
      sourceLicenses: ["CC-BY-4.0"],
      attributionRequirements: ["EXAMPLE: CC-BY attribution"],
      excludedSources: ["EXAMPLE: real-person dataset"],
      cleanRoomRequirements: [],
      capabilityPacks: ["companion-core"],
    },
    provenance: {
      sources: [
        {
          repository: "https://example.invalid/sid-fixture-sources",
          license: "CC-BY-4.0",
        },
      ],
      lintVerdict: "pass",
      personalRecordsExcluded: true,
      notes: "EXAMPLE: personal-only record, physically excluded from commercial builds.",
    },
  },
];

/**
 * Fixture client: every operation is scoped to EXAMPLE_CREATOR_SID only, so a
 * different tenant receives nothing — cross-tenant access rejected by default.
 */
export class FixtureLibraryClient implements LibraryClient {
  private scoped(creatorSid: string): TemplateDetail[] {
    if (creatorSid !== EXAMPLE_CREATOR_SID) return [];
    return fixtures;
  }

  async search(params: SearchParams): Promise<SearchResult> {
    const q = (params.query ?? "").trim().toLowerCase();
    const matched = this.scoped(params.creatorSid).filter((t) => {
      if (params.classification && t.classification !== params.classification) return false;
      if (params.division && t.division !== params.division) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.division.toLowerCase().includes(q) ||
        t.summary?.toLowerCase().includes(q) === true
      );
    });
    return { query: params.query ?? "", total: matched.length, templates: matched };
  }

  async get(id: string, creatorSid: string): Promise<TemplateDetail> {
    const found = this.scoped(creatorSid).find((t) => t.id === id);
    if (!found) throw new Error(`template not found: ${id}`);
    return found;
  }

  async divisions(creatorSid: string): Promise<string[]> {
    const divisions = new Set(this.scoped(creatorSid).map((t) => t.division));
    return [...divisions].sort();
  }
}

export const fixtureClient = new FixtureLibraryClient();

/** Kept for tests that need the raw example set. */
export function exampleClassifications(): Classification[] {
  return fixtures.map((f) => f.classification);
}
