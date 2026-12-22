import { isHome } from "../store/opening.ts";
import type { Store } from "../store/store.ts";
import { secretKey } from "./signature.ts";

/** The connection with superbaileys. Each part works without the others. */
export interface Integration {
  /** Checks what superbaileys sends. Null accepts nothing. */
  receiveKey: Buffer | null;
  /** What superbaileys shows to read the store. Null shows nothing. */
  readKey: string | null;
  /** Where the orders go, and what signs them. Null sends nothing. */
  send: { url: string; key: Buffer } | null;
  /** Where to read again what superbaileys changed. */
  feed: { url: string; key: string } | null;
  /** Asks superbaileys to send the messages of the team. It needs `send`. */
  messages: boolean;
  /** Asks superbaileys for the sales that the team makes and changes. It needs `send` too. */
  sales: boolean;
}

/** Reads the settings. What is wrong is left off, and the log says so without its value. */
export function readIntegration(env: NodeJS.ProcessEnv, store: Pick<Store, "test">): Integration {
  const secret = (name: string) => {
    const key = env[name] ? secretKey(env[name]) : null;
    if (env[name] && !key) console.warn(`${name} is not whsec_ and base64, so it is not used`);
    return key;
  };
  const bearer = (name: string) => {
    const key = env[name] || null;
    if (key && key.length < 24) console.warn(`${name} is too short, so it is not used`);
    return key && key.length >= 24 ? key : null;
  };
  const address = (name: string) => {
    const url = env[name];
    if (!url) return null;
    if (!URL.canParse(url) || new URL(url).protocol !== "https:") {
      console.warn(`${name} is not an https address, so it is not used`);
      return null;
    }
    // A copy of the store at another address must not tell anyone about real customers.
    if (!store.test && !isHome(env)) {
      console.warn(`${name} is not used, because this is not the address of the store`);
      return null;
    }
    return url;
  };
  const [sendUrl, sendKey] = [address("INTEGRATION_URL"), secret("INTEGRATION_SEND_SECRET")];
  const [feedUrl, feedKey] = [address("INTEGRATION_FEED_URL"), bearer("INTEGRATION_FEED_KEY")];
  const send = sendUrl && sendKey ? { url: sendUrl, key: sendKey } : null;
  /** What is turned on by itself, because superbaileys delivers each thing in its time. */
  const isOn = (name: string) => {
    const value = env[name];
    if (value && value !== "on") console.warn(`${name} only knows the value on, so it is off`);
    if (value === "on" && !send) console.warn(`${name} is off, because INTEGRATION_URL and INTEGRATION_SEND_SECRET do not work`);
    return value === "on" && send !== null;
  };
  return {
    receiveKey: secret("INTEGRATION_RECEIVE_SECRET"),
    readKey: bearer("INTEGRATION_READ_KEY"),
    send,
    feed: feedUrl && feedKey ? { url: feedUrl, key: feedKey } : null,
    messages: isOn("INTEGRATION_MESSAGES"),
    sales: isOn("INTEGRATION_SALES"),
  };
}
