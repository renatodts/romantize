import { createHmac, timingSafeEqual } from "node:crypto";

/** Standard Webhooks 1.0.0: https://github.com/standard-webhooks/standard-webhooks */

export interface Signed {
  id: string;
  /** Seconds since 1970, of this try. */
  timestamp: string;
  signature: string;
}

const prefix = "whsec_";
/** How far the time of a message may be from now, before it counts as an old one sent again. */
const toleranceSeconds = 5 * 60;

/** The key inside `whsec_...`, or null when it is not one, or too short to be safe. */
export function secretKey(secret: string) {
  if (!secret.startsWith(prefix)) return null;
  const key = Buffer.from(secret.slice(prefix.length), "base64");
  return key.length >= 24 && key.length <= 64 ? key : null;
}

export function sign(key: Buffer, id: string, timestamp: string, body: string) {
  return `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
}

/** `body` is the text as it came. While a secret changes there may be several signatures, and one is enough. */
export function isSignedBy(key: Buffer, { id, timestamp, signature }: Signed, body: string, now = Date.now()) {
  if (!id || id.length > 200 || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > toleranceSeconds) return false;
  const right = Buffer.from(sign(key, id, timestamp, body));
  return signature.split(" ").some((one) => {
    const given = Buffer.from(one);
    return given.length === right.length && timingSafeEqual(given, right);
  });
}
