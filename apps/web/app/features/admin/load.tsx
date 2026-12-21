import { RefreshCw } from "lucide-react";
import { redirect, useRevalidator, useRouteError } from "react-router";
import { loginPageFor } from "./api";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";
import { errorMessage } from "./words";

/** Reads a page's data, and sends whoever may not see it to the page that lets them in. */
export async function load<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const page = loginPageFor(error);
    if (page) throw redirect(page);
    throw error;
  }
}

export function LoadError() {
  const error = useRouteError();
  const { revalidate, state } = useRevalidator();
  return (
    <main className="mx-auto w-full max-w-xl p-4 md:p-6">
      <Alert variant="destructive">
        <AlertTitle>Esta página não abriu</AlertTitle>
        <AlertDescription>
          <p>{errorMessage(error)}</p>
          <Button className="mt-2" variant="outline" size="sm" disabled={state !== "idle"} onClick={revalidate}>
            <RefreshCw /> Tentar de novo
          </Button>
        </AlertDescription>
      </Alert>
    </main>
  );
}

export function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6" aria-busy="true">
      <p className="sr-only" role="status">
        Carregando
      </p>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-40 w-full" />
    </main>
  );
}
