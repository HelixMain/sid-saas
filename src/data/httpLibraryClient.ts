import type {
  LibraryClient,
  SearchParams,
  SearchResult,
  TemplateDetail,
} from "../domain/types";

/**
 * HTTP client for the sid-template-library REST API (proposed contract in
 * docs/library-contract.md). Every request carries the `creator_sid` tenant
 * scope as a query parameter — the library enforces it server-side (§21) and
 * this client never omits it (§35 tenant isolation).
 */
export class HttpLibraryClient implements LibraryClient {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async request<T>(path: string, query: Record<string, string>, creatorSid: string): Promise<T> {
    if (!creatorSid) throw new Error("creator_sid scope is required for every library request");
    const url = new URL(path, this.baseUrl);
    url.searchParams.set("creator_sid", creatorSid);
    for (const [key, value] of Object.entries(query)) {
      if (value) url.searchParams.set(key, value);
    }
    const res = await this.fetchImpl(url.toString(), {
      headers: { accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error(`library API ${res.status} for ${path}`);
    }
    return (await res.json()) as T;
  }

  async search(params: SearchParams): Promise<SearchResult> {
    return this.request<SearchResult>(
      "/templates",
      {
        q: params.query ?? "",
        classification: params.classification ?? "",
        division: params.division ?? "",
      },
      params.creatorSid,
    );
  }

  async get(id: string, creatorSid: string): Promise<TemplateDetail> {
    return this.request<TemplateDetail>(`/templates/${encodeURIComponent(id)}`, {}, creatorSid);
  }

  async divisions(creatorSid: string): Promise<string[]> {
    const res = await this.request<{ divisions: string[] }>("/divisions", {}, creatorSid);
    return res.divisions;
  }
}
