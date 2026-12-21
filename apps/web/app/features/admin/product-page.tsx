import type { PanelPhoto, PanelProduct, PanelSize, ProductForm, SizeForm } from "@romantize/core";
import { ArrowDown, ArrowLeft, ArrowUp, ImageUp, Plus, Trash2 } from "lucide-react";
import { type ChangeEvent, type FormEvent, useId, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { Page } from "./page";
import { isConflict, LeaveGuard, SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "./ui/field";
import { Switch } from "./ui/switch";
import { collectionNames, errorMessage } from "./words";

/** A size as it is being edited: what the API receives, plus the photo to show. */
interface SizeDraft extends SizeForm {
  key: string;
  photo: PanelPhoto | null;
}

type Draft = Omit<ProductForm, "sizes"> & { sizes: SizeDraft[] };

const text = (value: number | null) => String(value ?? "");

function draftSize(size: PanelSize): SizeDraft {
  return {
    key: size.id,
    id: size.id,
    label: size.label,
    price: size.priceCents ? (size.priceCents / 100).toFixed(2).replace(".", ",").replace(",00", "") : "",
    weight: text(size.weightG),
    length: text(size.lengthCm),
    width: text(size.widthCm),
    height: text(size.heightCm),
    photo: size.photo,
    photoId: size.photo?.id ?? null,
    photoAlt: size.photoAlt,
  };
}

function draftOf(product: PanelProduct): Draft {
  const { version, name, scent, mood, published, sizes } = product;
  return { version, name, scent, mood, published, sizes: sizes.map(draftSize) };
}

const emptySize = (key: string): SizeDraft => ({
  key,
  label: "",
  price: "",
  weight: "",
  length: "",
  width: "",
  height: "",
  photo: null,
  photoId: null,
  photoAlt: "",
});

export function ProductPage({ product }: { product: PanelProduct }) {
  const [saved, setSaved] = useState(() => draftOf(product));
  const [draft, setDraft] = useState(saved);
  const [added, setAdded] = useState(0);
  const { save, saving, error, clear, problem } = useSave();
  const { revalidate } = useRevalidator();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const change = (part: Partial<Draft>) => setDraft((current) => ({ ...current, ...part }));
  const changeSize = (key: string, part: Partial<SizeDraft>) =>
    setDraft((current) => ({
      ...current,
      sizes: current.sizes.map((size) => (size.key === key ? { ...size, ...part } : size)),
    }));

  function start(next: PanelProduct) {
    const fresh = draftOf(next);
    setSaved(fresh);
    setDraft(fresh);
    clear();
  }

  function move(index: number, by: 1 | -1) {
    const sizes = [...draft.sizes];
    const [size] = sizes.splice(index, 1);
    if (size) sizes.splice(index + by, 0, size);
    change({ sizes });
    // Messages point at sizes by their place.
    clear();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const form: ProductForm = { ...draft, sizes: draft.sizes.map(({ key, photo, ...size }) => size) };
    const next = await save(() => api.put<PanelProduct>(`/admin/products/${product.id}`, form));
    if (!next) return;
    start(next);
    toast.success(next.published ? "Salvo. O site já mostra a mudança." : "Salvo. O produto está fora do site.");
  }

  async function openCurrent() {
    const current = await save(() => api.get<PanelProduct>(`/admin/products/${product.id}`));
    if (current) start(current);
    await revalidate();
  }

  return (
    <Page
      title={saved.name}
      description={collectionNames[product.collection]}
      action={
        <Button variant="ghost" size="sm" asChild>
          <Link to="/admin/produtos">
            <ArrowLeft /> Produtos
          </Link>
        </Button>
      }
    >
      <LeaveGuard when={dirty} />
      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        <fieldset disabled={saving} className="contents">
          <Card>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <PublishedField checked={draft.published} onChange={(published) => change({ published })} />
              <TextField
                label="Nome"
                value={draft.name}
                onValue={(name) => change({ name })}
                problem={problem("name")}
              />
              <TextField
                label="Fragrância"
                value={draft.scent}
                onValue={(scent) => change({ scent })}
                problem={problem("scent")}
              />
              {product.collection === "rituais" && (
                <TextField
                  className="md:col-span-2"
                  label="Momento"
                  hint="A frase em itálico no cartão da vela, como “Descanso, desacelerar, noite”."
                  value={draft.mood}
                  onValue={(mood) => change({ mood })}
                  problem={problem("mood")}
                />
              )}
            </CardContent>
          </Card>

          <section aria-labelledby="sizes" className="flex flex-col gap-4">
            <div>
              <h2 id="sizes" className="font-medium">
                Tamanhos
              </h2>
              <p className="text-sm text-muted-foreground">
                O site mostra na ordem abaixo e começa pelo último.
              </p>
            </div>
            {problem("sizes") && <FieldError>Adicione pelo menos um tamanho para publicar.</FieldError>}
            {draft.sizes.map((size, index) => (
              <SizeCard
                key={size.key}
                size={size}
                first={index === 0}
                last={index === draft.sizes.length - 1}
                problem={(field) => problem(`sizes.${index}.${field}`)}
                onChange={(part) => changeSize(size.key, part)}
                onMove={(by) => move(index, by)}
                onRemove={() => {
                  change({ sizes: draft.sizes.filter((other) => other.key !== size.key) });
                  clear();
                }}
              />
            ))}
            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={draft.sizes.length >= 10}
              onClick={() => {
                change({ sizes: [...draft.sizes, emptySize(`new-${added}`)] });
                setAdded(added + 1);
              }}
            >
              <Plus /> Adicionar tamanho
            </Button>
          </section>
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
    </Page>
  );
}

export function SaveBar({ saving, dirty }: { saving: boolean; dirty: boolean }) {
  return (
    <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t bg-background/95 p-4 md:-mx-6 md:px-6">
      <Button type="submit" disabled={saving || !dirty}>
        {saving ? "Salvando…" : "Salvar"}
      </Button>
      <p className="text-sm text-muted-foreground" role="status">
        {dirty ? "Há mudanças não salvas." : "Tudo salvo."}
      </p>
    </div>
  );
}

function PublishedField({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="md:col-span-2">
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={`${id}-hint`} />
      <FieldContent>
        <FieldLabel htmlFor={id}>Mostrar no site</FieldLabel>
        <FieldDescription id={`${id}-hint`}>
          Para aparecer no site, cada tamanho precisa de preço, foto e descrição da foto.
        </FieldDescription>
      </FieldContent>
    </Field>
  );
}

interface SizeCardProps {
  size: SizeDraft;
  first: boolean;
  last: boolean;
  problem: (field: string) => string | undefined;
  onChange: (part: Partial<SizeDraft>) => void;
  onMove: (by: 1 | -1) => void;
  onRemove: () => void;
}

function SizeCard({ size, first, last, problem, onChange, onMove, onRemove }: SizeCardProps) {
  const name = size.label || "Novo tamanho";
  return (
    <Card role="group" aria-label={name}>
      <CardHeader>
        <CardTitle>
          <h3>{name}</h3>
        </CardTitle>
        <CardAction className="flex">
          <Button type="button" variant="ghost" size="icon" disabled={first} onClick={() => onMove(-1)}>
            <ArrowUp /> <span className="sr-only">Subir {name}</span>
          </Button>
          <Button type="button" variant="ghost" size="icon" disabled={last} onClick={() => onMove(1)}>
            <ArrowDown /> <span className="sr-only">Descer {name}</span>
          </Button>
          <Button type="button" variant="ghost" size="icon" onClick={onRemove}>
            <Trash2 /> <span className="sr-only">Remover {name}</span>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-[14rem_1fr]">
        <PhotoPicker size={size} problem={problem("photo")} onPick={(photo) => onChange({ photo, photoId: photo.id })} />
        <div className="grid content-start gap-5 sm:grid-cols-2">
          <TextField
            label="Nome do tamanho"
            placeholder="170 g"
            value={size.label}
            onValue={(label) => onChange({ label })}
            problem={problem("label")}
          />
          <TextField
            label="Preço (R$)"
            placeholder="65,00"
            inputMode="decimal"
            value={size.price}
            onValue={(price) => onChange({ price })}
            problem={problem("price")}
          />
          <TextField
            className="sm:col-span-2"
            label="Descrição da foto"
            hint="Para quem não vê a imagem, como “Vela Calma de 170 g, com rótulo lavanda”."
            value={size.photoAlt}
            onValue={(photoAlt) => onChange({ photoAlt })}
            problem={problem("photoAlt")}
          />
          <fieldset className="grid grid-cols-2 gap-4 sm:col-span-2 lg:grid-cols-4">
            <legend className="mb-3 text-sm text-muted-foreground">Vela já embalada, para calcular o frete</legend>
            {(
              [
                ["weight", "Peso (g)"],
                ["length", "Comprimento (cm)"],
                ["width", "Largura (cm)"],
                ["height", "Altura (cm)"],
              ] as const
            ).map(([field, label]) => (
              <TextField
                key={field}
                label={label}
                inputMode="numeric"
                value={size[field]}
                onValue={(value) => onChange({ [field]: value })}
                problem={problem(field)}
              />
            ))}
          </fieldset>
        </div>
      </CardContent>
    </Card>
  );
}

interface PhotoPickerProps {
  size: SizeDraft;
  problem?: string;
  onPick: (photo: PanelPhoto) => void;
}

function PhotoPicker({ size, problem, onPick }: PhotoPickerProps) {
  const id = useId();
  const { save, saving, error } = useSave();

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    const photo = await save(() => api.post<PanelPhoto>("/admin/photos", file));
    // The same file can be chosen again after a failure.
    input.value = "";
    if (photo) onPick(photo);
  }

  const message = error ? errorMessage(error) : problem;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex aspect-[4/5] w-full max-w-56 items-center justify-center overflow-hidden rounded-md border bg-muted">
        {size.photo ? (
          <img src={size.photo.src} alt={size.photoAlt} className="size-full object-cover" />
        ) : (
          <span className="text-sm text-muted-foreground">Sem foto</span>
        )}
      </div>
      <Button variant="outline" size="sm" asChild className="max-w-56 has-focus-visible:ring-[3px]">
        <label htmlFor={id} aria-disabled={saving}>
          <ImageUp /> {saving ? "Enviando…" : size.photo ? "Trocar foto" : "Escolher foto"}
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={saving}
            onChange={pick}
          />
        </label>
      </Button>
      {message && <FieldError>{message}</FieldError>}
    </div>
  );
}
