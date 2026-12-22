import type { PanelPhoto } from "@romantize/core";
import { ArrowDown, ArrowUp, ImageUp, Trash2 } from "lucide-react";
import { type ChangeEvent, useId, useState } from "react";
import { api, loginPageFor } from "./api";
import { photoTypes } from "./photo-field";
import { useSave } from "./save";
import { useTrackUpload } from "./uploads";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { FieldError } from "./ui/field";
import { errorMessage } from "./words";

export interface ExtraPhoto extends PanelPhoto {
  alt: string;
}

const most = 10;

interface MorePhotosProps {
  photos: ExtraPhoto[];
  problem: (field: string) => string | undefined;
  /** Takes the change as a function, because photos arrive while the person keeps typing. */
  onChange: (change: (photos: ExtraPhoto[]) => ExtraPhoto[]) => void;
  /** Messages point at photos by their place, so they leave when a place changes. */
  clear: () => void;
}

export function MorePhotos({ photos, problem, onChange, clear }: MorePhotosProps) {
  const id = useId();
  const { save, saving, error } = useSave();
  const track = useTrackUpload();
  const [progress, setProgress] = useState("");
  const [refused, setRefused] = useState<string[]>([]);

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const chosen = [...(input.files ?? [])];
    input.value = "";
    const files = chosen.slice(0, most - photos.length);
    const problems = chosen.length > files.length ? [`Cabem ${most} fotos. As últimas não foram enviadas.`] : [];
    setRefused(problems);
    // One at a time: the server has little memory, and a photo from a phone takes a lot of it.
    const upload = async () => {
      for (const [index, file] of files.entries()) {
        setProgress(files.length > 1 ? `Enviando ${index + 1} de ${files.length}…` : "Enviando…");
        try {
          const photo = await api.post<PanelPhoto>("/admin/photos", file);
          onChange((current) => [...current, { ...photo, alt: "" }]);
        } catch (failure) {
          if (loginPageFor(failure)) throw failure;
          problems.push(`${file.name}: ${errorMessage(failure)}`);
          setRefused([...problems]);
        }
      }
    };
    await save(() => track(upload()));
  }

  function move(index: number, by: 1 | -1) {
    onChange((current) => {
      const next = [...current];
      next.splice(index + by, 0, ...next.splice(index, 1));
      return next;
    });
    clear();
  }

  function remove(id: string) {
    onChange((current) => current.filter((other) => other.id !== id));
    clear();
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <div>
        <h2 id={`${id}-title`} className="font-medium">
          Mais fotos
        </h2>
        <p className="text-sm text-muted-foreground">
          Aparecem na página da vela depois das fotos dos tamanhos: a vela acesa, de perto, no ambiente. O ideal é 1600 ×
          2000.
        </p>
      </div>
      {photos.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {photos.map((photo, index) => {
            const name = `foto ${index + 1}`;
            return (
              <li key={photo.id}>
                <Card className="h-full flex-row gap-4 p-3">
                  <img src={photo.src} alt={photo.alt} className="aspect-[4/5] w-24 shrink-0 rounded-md object-cover" />
                  <div className="flex min-w-0 grow flex-col justify-between gap-2">
                    <TextField
                      label={`Descrição da ${name}`}
                      placeholder="Vela Calma acesa na sala"
                      value={photo.alt}
                      onValue={(alt) =>
                        onChange((current) => current.map((other) => (other.id === photo.id ? { ...other, alt } : other)))
                      }
                      problem={problem(`photos.${index}.photo`) ?? problem(`photos.${index}.alt`)}
                    />
                    <div className="flex">
                      <Button type="button" variant="ghost" size="icon" disabled={index === 0} onClick={() => move(index, -1)}>
                        <ArrowUp /> <span className="sr-only">Subir {name}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={index === photos.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown /> <span className="sr-only">Descer {name}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => remove(photo.id)}
                      >
                        <Trash2 /> <span className="sr-only">Remover {name}</span>
                      </Button>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {photos.length < most && (
        <Button variant="outline" asChild className="self-start has-focus-visible:ring-[3px]">
          <label htmlFor={id} aria-disabled={saving}>
            <ImageUp /> {saving ? progress : "Adicionar fotos"}
            <input id={id} type="file" accept={photoTypes} multiple className="sr-only" disabled={saving} onChange={pick} />
          </label>
        </Button>
      )}
      {error !== undefined && <FieldError>{errorMessage(error)}</FieldError>}
      {refused.map((message) => (
        <FieldError key={message}>{message}</FieldError>
      ))}
    </section>
  );
}
