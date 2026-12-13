/**
 * EXAMPLE fixture index for the in-repo sid-template-library CLI.
 *
 * Mirrors src/data/fixtureLibraryClient.ts (EXAMPLE records only — no real
 * inventory). The CLI (server/sid-template-library.mjs) is the fixture-
 * backed stand-in for the future sid-template-library binary; when the real
 * library lands, only this file's data source should change.
 */

export const EXAMPLE_CREATOR_SID = "example-creator-sid-not-a-real-identity";

export const FIXTURES = [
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
