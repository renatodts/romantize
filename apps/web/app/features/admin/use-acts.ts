import { useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import type { Tools } from "./purchase-menu";
import { errorMessage } from "./words";

/** The steps that change an order at once, without opening it. */
export function useActs(number: number | null, onDone: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const act: Tools["act"] = async (step, body, done) => {
    if (busy || number === null) return;
    setBusy(true);
    try {
      await api.post(`/admin/orders/${number}/${step}`, body);
      toast.success(done);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    // Refused or not, the page shows how it is now.
    await onDone();
    setBusy(false);
  };
  return { act, busy };
}
