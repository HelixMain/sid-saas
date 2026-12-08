import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EXAMPLE_CREATOR_SID, fixtureClient } from "../data/fixtureLibraryClient";
import { SearchResults } from "./components/SearchResults";
import { TemplateDetailView } from "./components/TemplateDetailView";

describe("read-only rendering", () => {
  it("renders search results with classification badges and links", async () => {
    const result = await fixtureClient.search({ query: "rust", creatorSid: EXAMPLE_CREATOR_SID });
    const html = renderToStaticMarkup(<SearchResults result={result} />);
    expect(html).toContain("Example Rust Engineer");
    expect(html).toContain("badge-commercial");
    expect(html).toContain("#/templates/example-rust-engineer");
    expect(html).toContain("engineering");
  });

  it("renders an empty state with no results", () => {
    const html = renderToStaticMarkup(
      <SearchResults result={{ query: "zzz", total: 0, templates: [] }} />,
    );
    expect(html).toContain("No templates match this search.");
  });

  it("renders manifest and provenance, and exposes no write controls", async () => {
    const detail = await fixtureClient.get("example-rust-engineer", EXAMPLE_CREATOR_SID);
    const html = renderToStaticMarkup(<TemplateDetailView detail={detail} />);

    // §16 manifest fields visible
    expect(html).toContain("sha256:example");
    expect(html).toContain("MIT");
    expect(html).toContain("EXAMPLE: retain MIT notice");
    expect(html).toContain("engineering-core");
    // §17 provenance view visible
    expect(html).toContain("Provenance");
    expect(html).toContain("pass");
    expect(html).toContain("Personal records excluded");
    expect(html).toContain("yes");
    // Read-only guard: no buttons or forms in the detail view
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
  });
});
