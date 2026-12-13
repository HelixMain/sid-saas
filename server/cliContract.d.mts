export interface CliSearchParams {
  query?: string;
  classification?: string;
  division?: string;
  creatorSid: string;
}

export function buildSearchArgv(params: CliSearchParams): string[];
export function buildGetArgv(id: string, creatorSid: string): string[];
export function buildListDivisionsArgv(creatorSid: string): string[];
export function buildProvenanceArgv(id: string, creatorSid: string): string[];
export function buildValidateArgv(creatorSid: string): string[];
export function buildPublishingGateArgv(id: string, creatorSid: string): string[];
export function parseJsonOutput(stdout: string): unknown;
