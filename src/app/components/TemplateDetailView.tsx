import type { TemplateDetail } from "../../domain/types";
import { ManifestPanel, ProvenancePanel } from "./Panels";

/**
 * Read-only template detail. Deliberately has no instantiate/request control:
 * instantiation is gatekeeper-only (§21) and the Phase 4 approval flow is not
 * part of this milestone.
 */
export function TemplateDetailView({ detail }: { detail: TemplateDetail }) {
  return (
    <article data-testid="template-detail">
      <header className="detail-header">
        <h1>{detail.name}</h1>
        <div className="result-meta">
          <span className={`badge badge-${detail.classification}`}>{detail.classification}</span>
          <span className="muted">{detail.division}</span>
          <span className="muted">v{detail.version}</span>
          <span className="mono muted">{detail.id}</span>
        </div>
        {detail.summary ? <p>{detail.summary}</p> : null}
      </header>
      <ManifestPanel manifest={detail.manifest} />
      <ProvenancePanel provenance={detail.provenance} />
      <p className="muted note">
        Read-only view. Instantiation and approval flows arrive with the
        gatekeeper slice; they are intentionally absent here.
      </p>
    </article>
  );
}
