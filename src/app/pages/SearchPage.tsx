import { useCallback, useEffect, useState } from "react";
import type { Classification, LibraryClient, SearchResult } from "../../domain/types";
import { searchHash } from "../router";
import { SearchResults } from "../components/SearchResults";

type Status = "loading" | "ready" | "error";

export function SearchPage({
  client,
  creatorSid,
  initialQuery,
  initialClassification,
  initialDivision,
  divisions,
}: {
  client: LibraryClient;
  creatorSid: string;
  initialQuery: string;
  initialClassification: string;
  initialDivision: string;
  divisions: string[];
}) {
  const [query, setQuery] = useState(initialQuery);
  const [classification, setClassification] = useState(initialClassification);
  const [division, setDivision] = useState(initialDivision);
  const [status, setStatus] = useState<Status>("loading");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const clearFilters = useCallback(() => {
    setQuery("");
    setClassification("");
    setDivision("");
    setReload((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    client
      .search({
        query: initialQuery,
        classification: initialClassification
          ? (initialClassification as Classification)
          : undefined,
        division: initialDivision || undefined,
        creatorSid,
      })
      .then((r) => {
        if (cancelled) return;
        setResult(r);
        setStatus("ready");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [client, creatorSid, initialQuery, initialClassification, initialDivision, reload]);

  return (
    <section>
      <h1>Template search</h1>
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          window.location.hash = searchHash({ query, classification, division });
        }}
      >
        <input
          type="search"
          aria-label="Search templates"
          placeholder="Search templates…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Classification filter"
          value={classification}
          onChange={(e) => setClassification(e.target.value)}
        >
          <option value="">All classifications</option>
          <option value="commercial">commercial</option>
          <option value="personal">personal</option>
        </select>
        <select
          aria-label="Division filter"
          value={division}
          onChange={(e) => setDivision(e.target.value)}
        >
          <option value="">All divisions</option>
          {divisions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <button type="submit">Search</button>
      </form>

      {status === "loading" ? <p className="muted">Loading…</p> : null}
      {status === "error" ? (
        <div className="error" role="alert">
          <p>Search failed: {error}</p>
          <button onClick={() => setReload((n) => n + 1)}>Retry</button>
        </div>
      ) : null}
      {status === "ready" && result ? (
        <SearchResults result={result} onRetry={clearFilters} />
      ) : null}
    </section>
  );
}
