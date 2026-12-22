import { formatPrice, type PanelCollection, type PanelProduct, sizeGaps } from "@romantize/core";
import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "./api";
import { Page } from "./page";
import { SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { Field, FieldLabel } from "./ui/field";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";
import { listGaps } from "./words";

/** The collections that have a product to list, on the site or not. */
export function withProducts(collections: PanelCollection[], products: PanelProduct[]) {
  return collections.filter(({ id }) => products.some((product) => product.collection === id));
}

interface ProductsPageProps {
  products: PanelProduct[];
  collections: PanelCollection[];
}

export function ProductsPage({ products, collections }: ProductsPageProps) {
  return (
    <Page
      title="Produtos"
      description="O que você salva aqui aparece no site na próxima visita."
      action={<NewProduct collections={collections} />}
    >
      {withProducts(collections, products).map(({ id, name }) => (
        <section key={id} aria-labelledby={id}>
          <h2 id={id} className="mb-3 font-medium">
            {name}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {products
              .filter((product) => product.collection === id)
              .map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}

function ProductCard({ product }: { product: PanelProduct }) {
  const { sizes } = product;
  const photo = sizes[sizes.length - 1]?.photo;
  const gaps = [...new Set(sizes.flatMap((size) => sizeGaps(size, product)))];
  return (
    <Card className="relative h-full flex-row gap-4 p-3 transition-colors hover:bg-accent/40">
      <div className="size-20 shrink-0 overflow-hidden rounded-md bg-muted">
        {photo && <img src={photo.src} alt="" className="size-full object-cover" />}
      </div>
      <div className="min-w-0 text-sm">
        <h3 className="font-medium break-words">
          <Link to={`/admin/produtos/${product.id}`} className="after:absolute after:inset-0">
            {product.name}
          </Link>
        </h3>
        <Badge variant={product.published ? "default" : "secondary"} className="my-1">
          {product.published ? "No site" : "Fora do site"}
        </Badge>
        {sizes.length === 0 && <p className="text-muted-foreground">Sem tamanhos</p>}
        {sizes.map((size) => (
          <p key={size.id} className="text-muted-foreground">
            {size.label} · {size.priceCents ? formatPrice(size.priceCents) : "sem preço"}
          </p>
        ))}
        {gaps.length > 0 && <p className="mt-1 text-xs">Falta: {listGaps(gaps)}</p>}
      </div>
    </Card>
  );
}

function NewProduct({ collections }: { collections: PanelCollection[] }) {
  const navigate = useNavigate();
  const { save, saving, error, problem } = useSave();
  const [name, setName] = useState("");
  const [collection, setCollection] = useState(collections[0]?.id ?? "");

  async function create(event: FormEvent) {
    event.preventDefault();
    const product = await save(() => api.post<PanelProduct>("/admin/products", { name, collection }));
    if (product) await navigate(`/admin/produtos/${product.id}`);
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus /> Novo produto
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={create} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle>Novo produto</DialogTitle>
            <DialogDescription>Ele começa fora do site, até você completar e publicar.</DialogDescription>
          </DialogHeader>
          <TextField label="Nome" value={name} onValue={setName} problem={problem("name")} autoComplete="off" />
          <Field>
            <FieldLabel htmlFor="new-collection">Coleção</FieldLabel>
            <NativeSelect
              id="new-collection"
              value={collection}
              onChange={(event) => setCollection(event.target.value)}
            >
              {collections.map(({ id, name }) => (
                <NativeSelectOption key={id} value={id}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <SaveError error={error} />
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving ? "Criando…" : "Criar produto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
