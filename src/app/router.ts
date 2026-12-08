/** Minimal hash router — keeps the skeleton dependency-light (no router lib). */

export type Route =
  | { kind: "search"; query: string; classification: string; division: string }
  | { kind: "template"; id: string }
  | { kind: "notFound" };

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, "");
  const [path = "/", queryString = ""] = raw.split("?");
  const params = new URLSearchParams(queryString);

  if (path === "/" || path === "") {
    return {
      kind: "search",
      query: params.get("q") ?? "",
      classification: params.get("classification") ?? "",
      division: params.get("division") ?? "",
    };
  }
  const match = path.match(/^\/templates\/([^/]+)$/);
  if (match) {
    return { kind: "template", id: decodeURIComponent(match[1]) };
  }
  return { kind: "notFound" };
}

export function searchHash(opts: {
  query?: string;
  classification?: string;
  division?: string;
}): string {
  const params = new URLSearchParams();
  if (opts.query) params.set("q", opts.query);
  if (opts.classification) params.set("classification", opts.classification);
  if (opts.division) params.set("division", opts.division);
  const qs = params.toString();
  return qs ? `#/?${qs}` : "#/";
}

export function templateHash(id: string): string {
  return `#/templates/${encodeURIComponent(id)}`;
}
