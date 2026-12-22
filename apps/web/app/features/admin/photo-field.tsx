import type { PanelPhoto } from "@romantize/core";
import { ImageUp, Trash2 } from "lucide-react";
import { type ChangeEvent, useId } from "react";
import { api } from "./api";
import { useSave } from "./save";
import { useTrackUpload } from "./uploads";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { FieldError } from "./ui/field";
import { errorMessage } from "./words";

export const photoTypes = "image/jpeg,image/png,image/webp";

/** One of the photos the site was built with, until the team sends the real one. */
export const isPlaceholder = (photo: PanelPhoto | null) => photo?.src.startsWith("/assets/placeholders/") ?? false;

interface PhotoFieldProps {
  photo: PanelPhoto | null;
  /** Names the field, when the page has more than one. */
  label?: string;
  hint?: string;
  alt?: string;
  /** The shape of the place on the site, as a class. */
  frame?: string;
  /** Keeps enough pixels for a whole screen. */
  banner?: boolean;
  problem?: string;
  onPick: (photo: PanelPhoto) => void;
  onRemove?: () => void;
}

export function PhotoField(props: PhotoFieldProps) {
  const { photo, label, hint, alt = label ?? "", frame = "aspect-[4/5] max-w-56", banner, problem, onPick, onRemove } = props;
  const id = useId();
  const { save, saving, error } = useSave();
  const track = useTrackUpload();

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    const path = `/admin/photos${banner ? "?for=banner" : ""}`;
    const stored = await save(() => track(api.post<PanelPhoto>(path, file)));
    // The same file can be chosen again after a failure.
    input.value = "";
    if (stored) onPick(stored);
  }

  const message = error ? errorMessage(error) : problem;
  return (
    <div className="flex flex-col gap-3" role="group" aria-label={label ?? "Foto"}>
      {label && (
        <div className="text-sm">
          <p className="font-medium">{label}</p>
          {hint && <p className="text-muted-foreground">{hint}</p>}
        </div>
      )}
      <div
        className={`relative flex w-full items-center justify-center overflow-hidden rounded-md border bg-muted ${frame}`}
      >
        {photo ? (
          <img src={photo.src} alt={alt} className="size-full object-cover" />
        ) : (
          <span className="text-sm text-muted-foreground">Sem foto</span>
        )}
        {isPlaceholder(photo) && (
          <Badge variant="secondary" className="absolute top-2 left-2">
            Foto provisória
          </Badge>
        )}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild className="has-focus-visible:ring-[3px]">
          <label htmlFor={id} aria-disabled={saving}>
            <ImageUp /> {saving ? "Enviando…" : photo ? "Trocar foto" : "Escolher foto"}
            <input id={id} type="file" accept={photoTypes} className="sr-only" disabled={saving} onChange={pick} />
          </label>
        </Button>
        {photo && onRemove && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 /> Remover
          </Button>
        )}
      </div>
      {message && <FieldError>{message}</FieldError>}
    </div>
  );
}
