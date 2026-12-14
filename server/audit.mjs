/**
 * Append-only audit log of bridge authorisation decisions (§13).
 *
 * One JSON line per decision, opened with the append flag so a restart extends
 * the log instead of truncating it. There is no update or delete path.
 *
 * A record carries the decision, the named refusal code, the surface, an
 * actor/tenant label and a short note. It never carries a bearer token, a key
 * or a response body, and `append` refuses credential-shaped text outright.
 *
 * Fail closed is the caller's rule: `append` throws `AuditWriteFailed`, and the
 * bridge answers 503 instead of serving a request it could not record.
 */
import { appendFileSync, readFileSync } from "node:fs";

export class AuditWriteFailed extends Error {
  constructor(message = "audit log is not writable; the action is refused") {
    super(message);
    this.name = "AuditWriteFailed";
  }
}

function lastSequence(path) {
  try {
    let last = 0;
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line);
        if (typeof parsed.seq === "number" && parsed.seq > last) last = parsed.seq;
      } catch {
        // A torn line stays where it is: append-only means never rewriting.
      }
    }
    return last;
  } catch {
    return 0;
  }
}

/**
 * @param {{path: string, now?: () => Date}} opts
 */
export function createAuditLog({ path, now = () => new Date() } = {}) {
  if (!path || typeof path !== "string") {
    throw new AuditWriteFailed("audit log needs a path");
  }
  let seq = lastSequence(path);

  return {
    /**
     * @param {{decision: "allow"|"refuse", code: string, surface: string, actor?: string|null, tenant?: string|null, note?: string}} entry
     */
    append(entry) {
      const record = { seq: seq + 1, at: now().toISOString(), ...entry };
      const line = JSON.stringify(record) + "\n";
      const lowered = line.toLowerCase();
      if (
        lowered.includes("-----begin") ||
        lowered.includes("authorization:") ||
        /bearer\s+[a-z0-9._~+/=-]{8,}/.test(lowered)
      ) {
        throw new AuditWriteFailed(
          "audit record looks like it carries credential text; the action is refused",
        );
      }
      try {
        appendFileSync(path, line, { encoding: "utf8", flag: "a", mode: 0o600 });
      } catch {
        throw new AuditWriteFailed();
      }
      seq = record.seq;
      return record;
    },

    read() {
      try {
        return readFileSync(path, "utf8")
          .split("\n")
          .filter((line) => line.trim())
          .map((line) => JSON.parse(line));
      } catch {
        return [];
      }
    },
  };
}
