import { warnOfAccess } from "./access.ts";
import { sendEmails } from "./outbox.ts";
import { followParcels } from "./parcels.ts";
import { returnMoney } from "./refunds.ts";
import type { Store } from "./store.ts";
import { tendOrders } from "./tending.ts";

/** Runs what the store does by itself, one round at a time. Two copies of the API can do it at once. */
export function startJobs(store: Store, everyMs = 30_000) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const round = async () => {
    for (const work of [tendOrders, returnMoney, followParcels, warnOfAccess, sendEmails]) {
      await work(store).catch((error: Error) => console.error(`${work.name} failed:`, error.name));
    }
    if (!stopped) timer = setTimeout(round, everyMs);
  };
  void round();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
