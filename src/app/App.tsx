import { useEffect, useMemo, useState } from "react";
import type { LibraryClient } from "../domain/types";
import { loadConfig, makeClient, type LibraryConfig } from "../data/config";
import { EXAMPLE_CREATOR_SID } from "../data/fixtureLibraryClient";
import { parseRoute } from "./router";
import { SearchPage } from "./pages/SearchPage";
import { TemplateDetailPage } from "./pages/TemplateDetailPage";

function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

export function App({ config, client }: { config?: LibraryConfig; client?: LibraryClient }) {
  const resolvedConfig = useMemo(() => config ?? loadConfig(), [config]);
  const resolvedClient = useMemo(() => client ?? makeClient(resolvedConfig), [client, resolvedConfig]);
  const hash = useHashRoute();
  const route = parseRoute(hash);

  // Fixture mode runs under the EXAMPLE tenant scope; http mode requires an
  // explicit scope until authentication exists (open decisions 6 and 10).
  const creatorSid =
    resolvedConfig.mode === "fixture" && !resolvedConfig.creatorSid
      ? EXAMPLE_CREATOR_SID
      : resolvedConfig.creatorSid;

  const [divisions, setDivisions] = useState<string[]>([]);
  useEffect(() => {
    if (!creatorSid) return;
    let cancelled = false;
    resolvedClient
      .divisions(creatorSid)
      .then((d) => {
        if (!cancelled) setDivisions(d);
      })
      .catch(() => {
        if (!cancelled) setDivisions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedClient, creatorSid]);

  if (resolvedConfig.mode !== "fixture" && !creatorSid) {
    return (
      <div className="error" role="alert">
        <p>
          VITE_SID_CREATOR_SID is not set. Every library request must carry the
          tenant scope (handoff §35).
        </p>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <strong>SID</strong>
        <span className="muted">Template Library — read-only preview</span>
      </header>
      <main>
        {route.kind === "search" ? (
          <SearchPage
            client={resolvedClient}
            creatorSid={creatorSid}
            initialQuery={route.query}
            initialClassification={route.classification}
            initialDivision={route.division}
            divisions={divisions}
          />
        ) : null}
        {route.kind === "template" ? (
          <TemplateDetailPage client={resolvedClient} id={route.id} creatorSid={creatorSid} />
        ) : null}
        {route.kind === "notFound" ? (
          <div className="empty">
            <p>Page not found.</p>
            <a href="#/">Back to search</a>
          </div>
        ) : null}
      </main>
      <footer className="app-footer muted">
        sid-saas · Phase 4 slice · no auth, billing or instantiation yet
      </footer>
    </div>
  );
}
