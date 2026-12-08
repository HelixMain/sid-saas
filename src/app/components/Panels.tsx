import type { ProvenanceRecord, TemplateManifest } from "../../domain/types";

/** Provenance and licensing view (handoff §16 manifest fields, §17 rules). */
export function ProvenancePanel({ provenance }: { provenance: ProvenanceRecord }) {
  return (
    <section className="panel" data-testid="provenance-panel">
      <h2>Provenance</h2>
      <dl>
        <dt>License lint</dt>
        <dd data-testid="lint-verdict">{provenance.lintVerdict}</dd>
        <dt>Personal records excluded</dt>
        <dd>{provenance.personalRecordsExcluded ? "yes" : "no"}</dd>
      </dl>
      <h3>Sources</h3>
      <ul className="sources">
        {provenance.sources.map((s) => (
          <li key={`${s.repository}::${s.license}`}>
            <span className="mono">{s.repository}</span> — <strong>{s.license}</strong>
            {s.attribution ? <div className="muted">Attribution: {s.attribution}</div> : null}
          </li>
        ))}
      </ul>
      {provenance.notes ? <p className="muted">{provenance.notes}</p> : null}
    </section>
  );
}

export function ManifestPanel({ manifest }: { manifest: TemplateManifest }) {
  return (
    <section className="panel" data-testid="manifest-panel">
      <h2>Manifest</h2>
      <dl>
        <dt>Version</dt>
        <dd>{manifest.version}</dd>
        <dt>Hash</dt>
        <dd className="mono break">{manifest.hash}</dd>
        <dt>Classification</dt>
        <dd>{manifest.classification}</dd>
        <dt>Source repositories</dt>
        <dd>
          <ul>
            {manifest.sourceRepositories.map((r) => (
              <li key={r} className="mono">
                {r}
              </li>
            ))}
          </ul>
        </dd>
        <dt>Source licenses</dt>
        <dd>
          <ul>
            {manifest.sourceLicenses.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </dd>
        <dt>Attribution requirements</dt>
        <dd>
          <ul>
            {manifest.attributionRequirements.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </dd>
        <dt>Excluded sources</dt>
        <dd>
          <ul>
            {manifest.excludedSources.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </dd>
        <dt>Clean-room requirements</dt>
        <dd>
          <ul>
            {manifest.cleanRoomRequirements.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </dd>
        <dt>Capability packs</dt>
        <dd>
          <ul>
            {manifest.capabilityPacks.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </dd>
      </dl>
    </section>
  );
}
