import { fixtureClient } from "./fixtureLibraryClient";
import { HttpLibraryClient } from "./httpLibraryClient";
import type { LibraryClient } from "../domain/types";

export type LibraryMode = "fixture" | "http";

export interface LibraryConfig {
  mode: LibraryMode;
  /** REST base of the library API, or of server/bridge.mjs when using the CLI fallback. */
  apiBase: string;
  /** Tenant scope placeholder until authentication exists (open decisions 6 and 10). */
  creatorSid: string;
}

export function loadConfig(
  env: Record<string, string | undefined> = import.meta.env,
): LibraryConfig {
  const mode = (env.VITE_SID_LIBRARY_MODE ?? "fixture") as LibraryMode;
  if (mode !== "fixture" && mode !== "http") {
    throw new Error(`unknown VITE_SID_LIBRARY_MODE: ${mode}`);
  }
  return {
    mode,
    apiBase: env.VITE_SID_LIBRARY_API_BASE ?? "",
    creatorSid: env.VITE_SID_CREATOR_SID ?? "",
  };
}

export function makeClient(config: LibraryConfig): LibraryClient {
  if (config.mode === "fixture") {
    // EXAMPLE tenant scope: fixtures only exist for the example creator.
    return fixtureClient;
  }
  if (!config.apiBase) {
    throw new Error("VITE_SID_LIBRARY_API_BASE is required in http mode");
  }
  return new HttpLibraryClient(config.apiBase);
}
