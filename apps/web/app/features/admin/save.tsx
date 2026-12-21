import type { FieldProblem } from "@romantize/core";
import { useCallback, useEffect, useState } from "react";
import { useBlocker, useNavigate } from "react-router";
import { ApiError, loginPageFor } from "./api";
import { Alert, AlertDescription } from "./ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { errorMessage, fieldMessage } from "./words";

/** Sends a form, and keeps what went wrong for the page to show. What was typed is never lost. */
export function useSave() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const fields: Record<string, FieldProblem> = error instanceof ApiError ? error.fields : {};

  const save = useCallback(
    async <T,>(send: () => Promise<T>): Promise<T | undefined> => {
      setSaving(true);
      setError(undefined);
      try {
        return await send();
      } catch (problem) {
        // Someone whose session ended goes in again. The unsaved-changes question still comes first.
        const page = loginPageFor(problem);
        if (page) await navigate(page);
        setError(problem);
        return undefined;
      } finally {
        setSaving(false);
      }
    },
    [navigate],
  );

  return {
    save,
    saving,
    error,
    clear: () => setError(undefined),
    problem: (field: string) => fieldMessage(field, fields[field]),
  };
}

export function SaveError({ error, children }: { error: unknown; children?: React.ReactNode }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>
        <p>{errorMessage(error)}</p>
        {children}
      </AlertDescription>
    </Alert>
  );
}

export const isConflict = (error: unknown) => error instanceof ApiError && error.code === "changed_elsewhere";

/** Asks before leaving a page with something typed and not saved. */
export function LeaveGuard({ when }: { when: boolean }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => when && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!when) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [when]);

  return (
    <AlertDialog open={blocker.state === "blocked"}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Sair sem salvar?</AlertDialogTitle>
          <AlertDialogDescription>O que você mudou nesta página será perdido.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => blocker.reset?.()}>Continuar editando</AlertDialogCancel>
          <AlertDialogAction onClick={() => blocker.proceed?.()}>Sair sem salvar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
