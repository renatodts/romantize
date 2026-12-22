import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router";
import { api } from "./api";

interface Waiting {
  /** How many purchases wait for the team, or null while it is not known. */
  count: number | null;
  setCount: (count: number) => void;
}

const WaitingContext = createContext<Waiting>({ count: null, setCount: () => {} });

/** Keeps the number beside "Pedidos" in the menu. The board corrects it with each answer. */
export function WaitingProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState<number | null>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    let current = true;
    void pathname;
    // The menu works without the number, such as while the store is off.
    api.get<{ waiting: number }>("/admin/board/waiting").then(
      ({ waiting }) => current && setCount(waiting),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [pathname]);
  const value = useMemo(() => ({ count, setCount }), [count]);
  return <WaitingContext value={value}>{children}</WaitingContext>;
}

export const useWaiting = () => useContext(WaitingContext);
