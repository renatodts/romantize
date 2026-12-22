import { useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { type Act, doings } from "./card-words";
import { errorMessage } from "./words";

/** For how long a message offers to take back what it tells. */
export const undoMs = 8000;

/** The steps that change an order at once, without opening it. What was done can be taken back from its message. */
export function useActs(number: number | null, onDone: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const send = async (name: Act, isUndo = false) => {
    const { step, body, done, undo } = doings[name];
    try {
      await api.post(`/admin/orders/${number}/${step}`, body);
      toast.success(done, isUndo ? {} : { duration: undoMs, action: { label: "Desfazer", onClick: () => void send(undo, true) } });
    } catch (error) {
      toast.error(errorMessage(error));
    }
    // Refused or not, the page shows how it is now.
    await onDone();
  };
  const act = async (name: Act) => {
    if (busy || number === null) return;
    setBusy(true);
    await send(name);
    setBusy(false);
  };
  return { act, busy };
}
