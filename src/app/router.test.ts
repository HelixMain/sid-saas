import { describe, expect, it } from "vitest";
import { parseRoute, searchHash, templateHash } from "./router";

describe("router", () => {
  it("parses the search route with filters", () => {
    expect(parseRoute("#/?q=rust&classification=commercial&division=engineering")).toEqual({
      kind: "search",
      query: "rust",
      classification: "commercial",
      division: "engineering",
    });
    expect(parseRoute("")).toEqual({
      kind: "search",
      query: "",
      classification: "",
      division: "",
    });
  });

  it("parses a template route and decodes the id", () => {
    expect(parseRoute(templateHash("example-rust-engineer"))).toEqual({
      kind: "template",
      id: "example-rust-engineer",
    });
    expect(parseRoute("#/templates/a%20b")).toEqual({ kind: "template", id: "a b" });
  });

  it("flags unknown routes", () => {
    expect(parseRoute("#/nope")).toEqual({ kind: "notFound" });
  });

  it("builds search hashes", () => {
    expect(searchHash({})).toBe("#/");
    expect(searchHash({ query: "rust", classification: "commercial" })).toBe(
      "#/?q=rust&classification=commercial",
    );
  });
});
