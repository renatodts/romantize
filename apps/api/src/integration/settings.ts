import type { Store } from "../store/store.ts";
import { secretKey } from "./signature.ts";

/** The connection with superbaileys. Each part works without the others. */
export interface Integration {
  /** Checks what superbaileys sends. Null accepts nothing. */
  receiveKey: Buffer | null;
  /** What superbaileys shows to read the store. Null shows nothing. */
  readKey: string | null;
}

/** Reads the settings. What is wrong is left off, and the log says so without its value. */
export function readIntegration(env: NodeJS.ProcessEnv, _store: Store): Integration {
  const receiveKey = env.INTEGRATION_RECEIVE_SECRET ? secretKey(env.INTEGRATION_RECEIVE_SECRET) : null;
  if (env.INTEGRATION_RECEIVE_SECRET && !receiveKey) console.warn("INTEGRATION_RECEIVE_SECRET is not whsec_ and base64, so it is not used");
  const readKey = env.INTEGRATION_READ_KEY || null;
  if (readKey && readKey.length < 24) console.warn("INTEGRATION_READ_KEY is too short, so it is not used");
  return { receiveKey, readKey: readKey && readKey.length >= 24 ? readKey : null };
}
