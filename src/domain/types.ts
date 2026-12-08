/**
 * Domain types for the read-only template library slice (handoff §16, §35).
 *
 * These types intentionally cover search, template detail and provenance only.
 * Instantiation, approval, agent and billing entities are out of scope for the
 * Phase 4 first milestone (open decisions 6 and 10 remain with Bino).
 */

export type Classification = "commercial" | "personal";

export interface TemplateSummary {
  id: string;
  name: string;
  division: string;
  classification: Classification;
  version: string;
  summary?: string;
}

/** One source entry of a template manifest (§16: source repositories + licenses). */
export interface ProvenanceSource {
  repository: string;
  license: string;
  attribution?: string;
}

/** The manifest fields the handoff requires every template record to record (§16). */
export interface TemplateManifest {
  templateId: string;
  version: string;
  hash: string;
  classification: Classification;
  sourceRepositories: string[];
  sourceLicenses: string[];
  attributionRequirements: string[];
  excludedSources: string[];
  cleanRoomRequirements: string[];
  capabilityPacks: string[];
}

export type LintVerdict = "pass" | "fail" | "pending";

/** Provenance and licensing view data (§17 licensing rules). */
export interface ProvenanceRecord {
  sources: ProvenanceSource[];
  lintVerdict: LintVerdict;
  personalRecordsExcluded: boolean;
  notes?: string;
}

export interface TemplateDetail extends TemplateSummary {
  manifest: TemplateManifest;
  provenance: ProvenanceRecord;
}

export interface SearchParams {
  query?: string;
  classification?: Classification;
  division?: string;
  /** Tenant scope. Every library operation must carry it (§21). */
  creatorSid: string;
}

export interface SearchResult {
  query: string;
  total: number;
  templates: TemplateSummary[];
}

/** Read-only port onto the template library (API or CLI behind one interface). */
export interface LibraryClient {
  search(params: SearchParams): Promise<SearchResult>;
  get(id: string, creatorSid: string): Promise<TemplateDetail>;
  divisions(creatorSid: string): Promise<string[]>;
}
