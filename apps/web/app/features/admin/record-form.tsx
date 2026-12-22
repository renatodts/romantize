import { type FormEvent, type ReactNode, useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { SaveBar } from "./product-page";
import { isConflict, LeaveGuard, SaveError, useSave } from "./save";
import { UploadsOf, useUploads } from "./uploads";
import { Button } from "./ui/button";

interface RecordFormProps<T extends { version: number }> {
  /** Where the record is read and saved. */
  path: string;
  record: T;
  /** What the API receives. */
  form: (record: T) => object;
  /** Called with the record as it is stored now. */
  onSaved?: (record: T) => void;
  children: (fields: {
    draft: T;
    change: (part: Partial<T>) => void;
    problem: (field: string) => string | undefined;
  }) => ReactNode;
}

/** Edits a copy of a record, and saves it against the version that was read. */
export function RecordForm<T extends { version: number }>(props: RecordFormProps<T>) {
  const { path, record, form, onSaved, children } = props;
  const [saved, setSaved] = useState(record);
  const [draft, setDraft] = useState(record);
  const { save, saving, error, clear, problem } = useSave();
  const { uploading, track } = useUploads();
  const dirty = JSON.stringify(form(draft)) !== JSON.stringify(form(saved));

  function start(next: T) {
    setSaved(next);
    setDraft(next);
    clear();
    onSaved?.(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = await save(() => api.put<T>(path, form(draft)));
    if (!next) return;
    start(next);
    toast.success("Salvo. O site já mostra a mudança.");
  }

  async function openCurrent() {
    const current = await save(() => api.get<T>(path));
    if (current) start(current);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <LeaveGuard when={dirty || uploading} />
      <fieldset disabled={saving} className="contents">
        <UploadsOf track={track}>
          {children({ draft, change: (part) => setDraft((current) => ({ ...current, ...part })), problem })}
        </UploadsOf>
      </fieldset>
      <SaveError error={error}>
        {isConflict(error) && (
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={openCurrent}>
            Descartar o que digitei e abrir a versão atual
          </Button>
        )}
      </SaveError>
      <SaveBar saving={saving} dirty={dirty} uploading={uploading} />
    </form>
  );
}
