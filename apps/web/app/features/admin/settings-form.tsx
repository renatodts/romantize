import type { PanelSettings } from "@romantize/core";
import { type FormEvent, type ReactNode, useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { SaveBar } from "./product-page";
import { isConflict, LeaveGuard, SaveError, useSave } from "./save";
import { Button } from "./ui/button";

type Area = "company" | "shipping";

interface Fields<T> {
  draft: T;
  change: (part: Partial<T>) => void;
  problem: (field: string) => string | undefined;
}

interface SettingsFormProps<A extends Area> {
  area: A;
  settings: PanelSettings;
  success: string;
  children: (fields: Fields<PanelSettings[A]>) => ReactNode;
}

/** The part that both settings pages share: saving against the version that was read. */
export function SettingsForm<A extends Area>({ area, settings, success, children }: SettingsFormProps<A>) {
  const [saved, setSaved] = useState(settings);
  const [draft, setDraft] = useState(settings[area]);
  const { save, saving, error, clear, problem } = useSave();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved[area]);

  function start(next: PanelSettings) {
    setSaved(next);
    setDraft(next[area]);
    clear();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = await save(() =>
      api.put<PanelSettings>(`/admin/settings/${area}`, { ...draft, version: saved.version }),
    );
    if (!next) return;
    start(next);
    toast.success(success);
  }

  async function openCurrent() {
    const current = await save(() => api.get<PanelSettings>("/admin/settings"));
    if (current) start(current);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <LeaveGuard when={dirty} />
      <fieldset disabled={saving} className="contents">
        {children({ draft, change: (part) => setDraft((current) => ({ ...current, ...part })), problem })}
      </fieldset>
      <SaveError error={error}>
        {isConflict(error) && (
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={openCurrent}>
            Descartar o que digitei e abrir a versão atual
          </Button>
        )}
      </SaveError>
      <SaveBar saving={saving} dirty={dirty} />
    </form>
  );
}
