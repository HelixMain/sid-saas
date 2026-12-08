import { useEffect, useState } from "react";
import type { LibraryClient, TemplateDetail } from "../../domain/types";
import { TemplateDetailView } from "../components/TemplateDetailView";

type Status = "loading" | "ready" | "error";

export function TemplateDetailPage({
  client,
  id,
  creatorSid,
}: {
  client: LibraryClient;
  id: string;
  creatorSid: string;
}) {
  const [status, setStatus] = useState<Status>("loading");
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    client
      .get(id, creatorSid)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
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
  }, [client, id, creatorSid, reload]);

  return (
    <section>
      <a href="#/">← Back to search</a>
      {status === "loading" ? <p className="muted">Loading…</p> : null}
      {status === "error" ? (
        <div className="error" role="alert">
          <p>Could not load template: {error}</p>
          <button onClick={() => setReload((n) => n + 1)}>Retry</button>
        </div>
      ) : null}
      {status === "ready" && detail ? <TemplateDetailView detail={detail} /> : null}
    </section>
  );
}
