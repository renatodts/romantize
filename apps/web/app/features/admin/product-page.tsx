import type { PanelCollection, PanelPhoto, PanelProduct, PanelSize, ProductForm, SizeForm } from "@romantize/core";
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { type ExtraPhoto, MorePhotos } from "./more-photos";
import { Page } from "./page";
import { PhotoField } from "./photo-field";
import { isConflict, LeaveGuard, SaveError, useSave } from "./save";
import { TextArea, TextField } from "./text-field";
import { UploadsOf, useUploads } from "./uploads";
import { Button } from "./ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "./ui/field";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";
import { Switch } from "./ui/switch";

/** A size as it is being edited: what the API receives, plus the photo to show. */
interface SizeDraft extends SizeForm {
  key: string;
  photo: PanelPhoto | null;
}

type Draft = Omit<ProductForm, "sizes" | "photos"> & {
  collection: string;
  description: string;
  tracksStock: boolean;
  photos: ExtraPhoto[];
  sizes: SizeDraft[];
};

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
    burnHours: text(size.burnHours),
    photo: size.photo,
    photoId: size.photo?.id ?? null,
    photoAlt: size.photoAlt,
  };
}

function draftOf(product: PanelProduct): Draft {
  const { version, name, scent, mood, collection, description, published, tracksStock, photos, sizes } = product;
  return {
    version,
    name,
    scent,
    mood,
    collection,
    description,
    published,
    tracksStock,
    photos,
    sizes: sizes.map(draftSize),
  };
}

const emptySize = (key: string): SizeDraft => ({
  key,
  label: "",
  price: "",
  weight: "",
  length: "",
  width: "",
  height: "",
  burnHours: "",
  photo: null,
  photoId: null,
  photoAlt: "",
});

interface ProductPageProps {
  product: PanelProduct;
  collections: PanelCollection[];
}

export function ProductPage({ product, collections }: ProductPageProps) {
  const [saved, setSaved] = useState(() => draftOf(product));
  const [draft, setDraft] = useState(saved);
  const [added, setAdded] = useState(0);
  const { save, saving, error, clear, problem } = useSave();
  const { revalidate } = useRevalidator();
  const { uploading, track } = useUploads();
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
    const form: ProductForm = {
      ...draft,
      photos: draft.photos.map(({ id, alt }) => ({ photoId: id, alt })),
      sizes: draft.sizes.map(({ key, photo, ...size }) => size),
    };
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
      description={collections.find(({ id }) => id === saved.collection)?.name}
      action={
        <Button variant="ghost" size="sm" asChild>
          <Link to="/admin/produtos">
            <ArrowLeft /> Produtos
          </Link>
        </Button>
      }
    >
      <LeaveGuard when={dirty || uploading} />
      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        <UploadsOf track={track}>
          <fieldset disabled={saving} className="contents">
            <Card>
              <CardContent className="grid gap-5 md:grid-cols-2">
                <PublishedField checked={draft.published} onChange={(published) => change({ published })} />
                <StockField
                  checked={draft.tracksStock}
                  saved={saved.tracksStock}
                  onChange={(tracksStock) => change({ tracksStock })}
                />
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
                <CollectionField
                  value={draft.collection}
                  collections={collections}
                  onValue={(collection) => change({ collection })}
                  problem={problem("collection")}
                />
                <TextField
                  label="Momento"
                  hint="Abre o texto da vela, como “Descanso, desacelerar, noite”."
                  value={draft.mood}
                  onValue={(mood) => change({ mood })}
                  problem={problem("mood")}
                />
                <TextArea
                  className="md:col-span-2"
                  label="Descrição"
                  hint="O texto da página da vela. Sem ela, o site fala só da cera e de onde a vela é feita."
                  rows={5}
                  value={draft.description}
                  onValue={(description) => change({ description })}
                  problem={problem("description")}
                />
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
            <MorePhotos
              photos={draft.photos}
              problem={problem}
              onChange={(next) => setDraft((current) => ({ ...current, photos: next(current.photos) }))}
              clear={clear}
            />
          </fieldset>
        </UploadsOf>

        <SaveError error={error}>
          {isConflict(error) && (
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={openCurrent}>
              Descartar o que digitei e abrir a versão atual
            </Button>
          )}
        </SaveError>
        <SaveBar saving={saving} dirty={dirty} uploading={uploading} />
      </form>
    </Page>
  );
}

export function SaveBar({ saving, dirty, uploading = false }: { saving: boolean; dirty: boolean; uploading?: boolean }) {
  return (
    <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t bg-background p-4 md:-mx-6 md:px-6">
      <Button type="submit" disabled={saving || uploading || !dirty}>
        {saving ? "Salvando…" : "Salvar"}
      </Button>
      <p className="text-sm text-muted-foreground" role="status">
        {uploading ? "Espere a foto terminar de subir." : dirty ? "Há mudanças não salvas." : "Tudo salvo."}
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

interface StockFieldProps {
  checked: boolean;
  /** What is stored now. */
  saved: boolean;
  onChange: (checked: boolean) => void;
}

function StockField({ checked, saved, onChange }: StockFieldProps) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="md:col-span-2">
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={`${id}-hint`} />
      <FieldContent>
        <FieldLabel htmlFor={id}>Controlar estoque</FieldLabel>
        <FieldDescription id={`${id}-hint`}>
          {checked
            ? "O site vende só até a quantidade contada de cada tamanho."
            : "O site vende todos os tamanhos sem precisar de quantidade, e a vela nunca aparece como esgotada."}
        </FieldDescription>
        {checked && !saved && (
          <p role="status" className="text-sm">
            Ao salvar, volta a valer a última contagem. Antes disso, confira a quantidade em{" "}
            <Link to="/admin/estoque" className="underline underline-offset-4">
              Estoque
            </Link>
            .
          </p>
        )}
      </FieldContent>
    </Field>
  );
}

interface CollectionFieldProps {
  value: string;
  collections: PanelCollection[];
  onValue: (collection: string) => void;
  problem?: string;
}

function CollectionField({ value, collections, onValue, problem }: CollectionFieldProps) {
  const id = useId();
  return (
    <Field data-invalid={Boolean(problem)}>
      <FieldLabel htmlFor={id}>Coleção</FieldLabel>
      <NativeSelect
        id={id}
        value={value}
        aria-invalid={Boolean(problem)}
        onChange={(event) => onValue(event.target.value)}
      >
        {collections.map((collection) => (
          <NativeSelectOption key={collection.id} value={collection.id}>
            {collection.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {problem && <FieldError>{problem}</FieldError>}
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
        <PhotoField
          photo={size.photo}
          alt={size.photoAlt}
          problem={problem("photo")}
          onPick={(photo) => onChange({ photo, photoId: photo.id })}
        />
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
          <TextField
            label="Tempo de queima (horas)"
            placeholder="40"
            inputMode="numeric"
            value={size.burnHours ?? ""}
            onValue={(burnHours) => onChange({ burnHours })}
            problem={problem("burnHours")}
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
