/**
 * Proposed CLI contract for sid-template-library (handoff §21: search, get,
 * list divisions, validate manifests, inspect provenance).
 *
 * Pure functions only — used by server/bridge.mjs and covered by unit tests.
 * The exact argv is pending alignment with the sid-template-library steward;
 * change it here and the bridge follows.
 */

/** @param {{query?: string, classification?: string, division?: string, creatorSid: string}} params */
export function buildSearchArgv(params) {
  const argv = ["template", "search"];
  if (params.query) argv.push("--query", params.query);
  if (params.classification) argv.push("--classification", params.classification);
  if (params.division) argv.push("--division", params.division);
  argv.push("--creator-sid", params.creatorSid, "--json");
  return argv;
}

/** @param {string} id @param {string} creatorSid */
export function buildGetArgv(id, creatorSid) {
  return ["template", "get", id, "--creator-sid", creatorSid, "--json"];
}

/** @param {string} creatorSid */
export function buildListDivisionsArgv(creatorSid) {
  return ["template", "list-divisions", "--creator-sid", creatorSid, "--json"];
}

/** @param {string} id @param {string} creatorSid */
export function buildProvenanceArgv(id, creatorSid) {
  return ["template", "provenance", id, "--creator-sid", creatorSid, "--json"];
}

/** @param {string} creatorSid */
export function buildValidateArgv(creatorSid) {
  return ["template", "validate", "--creator-sid", creatorSid, "--json"];
}

/** @param {string} id @param {string} creatorSid */
export function buildPublishingGateArgv(id, creatorSid) {
  return ["template", "publishing-gate", id, "--creator-sid", creatorSid, "--json"];
}

/** @param {string} stdout @returns {unknown} */
export function parseJsonOutput(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) throw new Error("empty CLI output");
  return JSON.parse(trimmed);
}
