import { describe, expect, it } from "vitest";
import {
  buildGetArgv,
  buildListDivisionsArgv,
  buildProvenanceArgv,
  buildValidateArgv,
  buildPublishingGateArgv,
  buildSearchArgv,
  parseJsonOutput,
} from "./cliContract.mjs";

describe("cli contract (proposed argv for sid-template-library)", () => {
  it("builds a scoped search command", () => {
    expect(
      buildSearchArgv({ query: "rust", classification: "commercial", creatorSid: "c1" }),
    ).toEqual([
      "template",
      "search",
      "--query",
      "rust",
      "--classification",
      "commercial",
      "--creator-sid",
      "c1",
      "--json",
    ]);
  });

  it("omits empty filters but always scopes the tenant", () => {
    expect(buildSearchArgv({ creatorSid: "c1" })).toEqual([
      "template",
      "search",
      "--creator-sid",
      "c1",
      "--json",
    ]);
  });

  it("builds get, list-divisions and provenance commands", () => {
    expect(buildGetArgv("t1", "c1")).toEqual([
      "template",
      "get",
      "t1",
      "--creator-sid",
      "c1",
      "--json",
    ]);
    expect(buildListDivisionsArgv("c1")).toEqual([
      "template",
      "list-divisions",
      "--creator-sid",
      "c1",
      "--json",
    ]);
    expect(buildProvenanceArgv("t1", "c1")).toEqual([
      "template",
      "provenance",
      "t1",
      "--creator-sid",
      "c1",
      "--json",
    ]);
  });

  it("builds a validate command", () => {
    expect(buildValidateArgv("c1")).toEqual([
      "template", "validate", "--creator-sid", "c1", "--json",
    ]);
  });

  it("builds a publishing-gate command", () => {
    expect(buildPublishingGateArgv("t1", "c1")).toEqual([
      "template", "publishing-gate", "t1", "--creator-sid", "c1", "--json",
    ]);
  });

  it("parses JSON output and rejects empty or invalid output", () => {
    expect(parseJsonOutput('{"total": 0}\n')).toEqual({ total: 0 });
    expect(() => parseJsonOutput("   ")).toThrow("empty CLI output");
    expect(() => parseJsonOutput("not json")).toThrow();
  });
});
