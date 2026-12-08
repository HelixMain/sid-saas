import type { SearchResult, TemplateSummary } from "../../domain/types";
import { searchHash, templateHash } from "../router";

function Badge({ classification }: { classification: TemplateSummary["classification"] }) {
  return (
    <span className={`badge badge-${classification}`}>{classification}</span>
  );
}

export function SearchResults({
  result,
  onRetry,
}: {
  result: SearchResult;
  onRetry?: () => void;
}) {
  if (result.total === 0) {
    return (
      <div className="empty" data-testid="empty-results">
        <p>No templates match this search.</p>
        {onRetry ? <button onClick={onRetry}>Clear filters</button> : null}
      </div>
    );
  }
  return (
    <ul className="results" data-testid="results">
      {result.templates.map((t) => (
        <li key={t.id} className="result-card">
          <a href={templateHash(t.id)}>{t.name}</a>
          <div className="result-meta">
            <Badge classification={t.classification} />
            <span className="muted">{t.division}</span>
            <span className="muted">v{t.version}</span>
          </div>
          {t.summary ? <p className="result-summary">{t.summary}</p> : null}
        </li>
      ))}
    </ul>
  );
}

export function filtersHash(opts: {
  query: string;
  classification: string;
  division: string;
}): string {
  return searchHash(opts);
}
