import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { TemplateDetail } from "../domain/types";
import { SearchResults } from "./components/SearchResults";
import { TemplateDetailView } from "./components/TemplateDetailView";

/**
 * Phase 4 search-to-detail acceptance against the REAL seed: the web layer
 * renders a real HelixMain entry (SID Protocol Core) with its computed
 * sha256 manifest hash and honest MIT provenance — no EXAMPLE placeholders.
 */
import seedJson from "../../server/seed/real-templates.json";

const seed = seedJson as unknown as { templates: TemplateDetail[] };
const sidCore = seed.templates.find((t) => t.id === "sid-core")!;

describe("real-seed rendering (Phase 4 acceptance)", () => {
  it("search results link to the real template", () => {
    const html = renderToStaticMarkup(
      <SearchResults
        result={{
          query: "sid",
          total: 1,
          templates: [sidCore],
        }}
      />,
    );
    expect(html).toContain("SID Protocol Core");
    expect(html).toContain("#/templates/sid-core");
    expect(html).toContain("identity");
    expect(html).toContain("v0.2.0");
  });

  it("detail shows the computed manifest hash and real provenance, read-only", () => {
    const html = renderToStaticMarkup(<TemplateDetailView detail={sidCore} />);
    expect(html).toContain(sidCore.manifest.hash);
    expect(html).toMatch(/sha256:[0-9a-f]{64}/);
    expect(html).not.toContain("example000");
    expect(html).toContain("https://github.com/cryptonomicsed-byte/sid");
    expect(html).toContain("MIT");
    expect(html).toContain("Provenance");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
  });
});
