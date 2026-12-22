import { type PanelCollection, type PanelProduct, type PanelSize, type StockMovement, type StockReason, stockReasons } from "@romantize/core";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { withProducts } from "./products-page";
import { formatDate, Page } from "./page";
import { isConflict, SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Field, FieldError, FieldLabel } from "./ui/field";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { errorMessage, reasonNames } from "./words";

export function StockPage({ products, collections }: { products: PanelProduct[]; collections: PanelCollection[] }) {
  const [openId, setOpenId] = useState<string>();
  const rows = products.flatMap((product) => product.sizes.map((size) => ({ product, size })));
  const open = rows.find(({ size }) => size.id === openId);

  return (
    <Page title="Estoque" description="Quantas velas prontas existem de cada tamanho.">
      {withProducts(collections, products).map(({ id, name }) => (
        <section key={id} aria-labelledby={id}>
          <h2 id={id} className="mb-3 font-medium">
            {name}
          </h2>
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Vela</TableHead>
                  <TableHead className="text-right">Quantidade</TableHead>
                  <TableHead>
                    <span className="sr-only">Ação</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows
                  .filter(({ product }) => product.collection === id)
                  .map(({ product, size }) => (
                    <TableRow key={size.id}>
                      <TableCell className="pl-4 whitespace-normal">
                        {product.name}
                        <span className="block text-muted-foreground">
                          {size.label}
                          {!product.published && " · fora do site"}
                        </span>
                      </TableCell>
                      {product.tracksStock ? (
                        <TableCell className="text-right text-base tabular-nums">{size.stock}</TableCell>
                      ) : (
                        <TableCell className="text-right text-muted-foreground">Sem controle</TableCell>
                      )}
                      <TableCell className="pr-4 text-right">
                        <Button variant="outline" size="sm" onClick={() => setOpenId(size.id)}>
                          Atualizar<span className="sr-only"> {`${product.name}, ${size.label}`}</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </Card>
        </section>
      ))}
      <Dialog open={Boolean(open)} onOpenChange={(next) => !next && setOpenId(undefined)}>
        <DialogContent className="max-h-[90svh] overflow-y-auto">
          {open && (
            <CountForm
              key={open.size.id}
              product={open.product}
              size={open.size}
              onDone={() => setOpenId(undefined)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}

interface CountFormProps {
  product: PanelProduct;
  size: PanelSize;
  onDone: () => void;
}

function CountForm({ product, size, onDone }: CountFormProps) {
  const title = `${product.name}, ${size.label}`;
  const { revalidate } = useRevalidator();
  const { save, saving, error, problem } = useSave();
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<StockReason | "">("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const saved = await save(async () => {
      try {
        return await api.post(`/admin/stock/${size.id}`, { quantity, expected: size.stock, reason });
      } catch (failure) {
        // The dialog then shows the current count, and the person decides again.
        if (isConflict(failure)) await revalidate();
        throw failure;
      }
    });
    if (!saved) return;
    onDone();
    toast.success(`${title}: ${quantity.trim()} no estoque.`);
    await revalidate();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          Hoje constam <strong className="text-foreground">{size.stock}</strong> no estoque.
          {!product.tracksStock && (
            <>
              {" "}
              Esta vela está sem controle de estoque, então este número não limita a venda. Para mudar isso,{" "}
              <Link to={`/admin/produtos/${product.id}`} className="underline underline-offset-4">
                abra a vela
              </Link>
              .
            </>
          )}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="grid gap-5" noValidate>
        <TextField
          label="Quantidade agora"
          inputMode="numeric"
          autoComplete="off"
          value={quantity}
          onValue={setQuantity}
          problem={problem("quantity")}
        />
        <Field data-invalid={Boolean(problem("reason"))}>
          <FieldLabel htmlFor="reason">Motivo</FieldLabel>
          <NativeSelect
            id="reason"
            value={reason}
            aria-invalid={Boolean(problem("reason"))}
            onChange={(event) => setReason(event.target.value as StockReason)}
          >
            <NativeSelectOption value="" disabled>
              Escolha o motivo
            </NativeSelectOption>
            {stockReasons.map((option) => (
              <NativeSelectOption key={option} value={option}>
                {reasonNames[option]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {problem("reason") && <FieldError>Escolha o motivo.</FieldError>}
        </Field>
        {isConflict(error) ? (
          <FieldError>A quantidade mudou enquanto você digitava. Confira o número atual e salve de novo.</FieldError>
        ) : (
          <SaveError error={error} />
        )}
        <Button type="submit" disabled={saving}>
          {saving ? "Salvando…" : "Salvar quantidade"}
        </Button>
      </form>
      {/* A new count means a new line in the history, so it is read again. */}
      <Movements key={size.stock} sizeId={size.id} />
    </>
  );
}

function Movements({ sizeId }: { sizeId: string }) {
  const [movements, setMovements] = useState<StockMovement[]>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    let current = true;
    api.get<StockMovement[]>(`/admin/stock/${sizeId}/movements`).then(
      (list) => current && setMovements(list),
      (problem: unknown) => current && setError(problem),
    );
    return () => {
      current = false;
    };
  }, [sizeId]);

  return (
    <section aria-labelledby="movements" className="border-t pt-4 text-sm">
      <h3 id="movements" className="mb-2 font-medium">
        Histórico
      </h3>
      {error ? (
        <p>{errorMessage(error)}</p>
      ) : !movements ? (
        <p className="text-muted-foreground">Carregando…</p>
      ) : movements.length === 0 ? (
        <p className="text-muted-foreground">Nenhuma mudança ainda.</p>
      ) : (
        <ul className="divide-y">
          {movements.map((movement) => (
            <li key={movement.at} className="flex flex-wrap justify-between gap-x-3 py-2">
              <span>
                De {movement.from} para {movement.to} · {reasonNames[movement.reason]}
              </span>
              <span className="text-muted-foreground">
                {movement.by ?? "Loja"}, {formatDate(movement.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
