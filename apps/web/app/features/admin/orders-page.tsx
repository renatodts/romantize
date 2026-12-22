import { formatPrice, orderViews, type TeamOrderLine, type TeamOrders } from "@romantize/core";
import { Search } from "lucide-react";
import { useState } from "react";
import { Form, Link } from "react-router";
import { api } from "./api";
import { placeName, viewNames } from "./order-words";
import { formatDate, Page } from "./page";
import { SaveError, useSave } from "./save";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { cn } from "./ui/cn";
import { Input } from "./ui/input";

interface OrdersPageProps {
  first: TeamOrders;
  show: string;
  q: string;
}

export function OrdersPage({ first, show, q }: OrdersPageProps) {
  const [orders, setOrders] = useState(first.orders);
  const [more, setMore] = useState(first.more);
  const { save, saving, error } = useSave();

  async function next() {
    const query = new URLSearchParams({ show, q, after: String(orders.at(-1)?.number ?? "") });
    const page = await save(() => api.get<TeamOrders>(`/admin/orders?${query}`));
    if (!page) return;
    setOrders((current) => [...current, ...page.orders]);
    setMore(page.more);
  }

  return (
    <Page title="Pedidos" description="O que a loja vendeu, e o que espera por vocês.">
      <Form role="search" className="flex gap-2" action="/admin/pedidos">
        <Input name="q" type="search" defaultValue={q} aria-label="Buscar por número, nome ou email" placeholder="Número, nome ou email" />
        <Button type="submit" variant="outline">
          <Search /> Buscar
        </Button>
      </Form>
      {q ? (
        <p className="flex flex-wrap items-center gap-x-3 text-sm">
          Resultado para “{q}”, em todos os pedidos.
          <Link to="/admin/pedidos" className="underline underline-offset-4">
            Limpar a busca
          </Link>
        </p>
      ) : (
        <nav aria-label="Quais pedidos" className="flex flex-wrap gap-2">
          {orderViews.map((view) => (
            <Button key={view} asChild size="sm" variant={view === show ? "default" : "outline"}>
              <Link to={`/admin/pedidos?show=${view}`} aria-current={view === show ? "page" : undefined}>
                {viewNames[view]}
              </Link>
            </Button>
          ))}
        </nav>
      )}
      {orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {q ? "Nenhum pedido tem este texto." : show === "todo" ? "Nada espera por vocês agora." : "Nenhum pedido aqui."}
        </p>
      ) : (
        <Card className="gap-0 py-0">
          <ul className="divide-y">
            {orders.map((order) => (
              <li key={order.number}>
                <OrderLine order={order} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      <SaveError error={error} />
      {more && (
        <Button variant="outline" className="self-center" onClick={next} disabled={saving}>
          {saving ? "Buscando…" : "Ver mais"}
        </Button>
      )}
    </Page>
  );
}

function OrderLine({ order }: { order: TeamOrderLine }) {
  return (
    <Link
      to={`/admin/pedidos/${order.number}`}
      className="group grid gap-x-4 gap-y-1 px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:grid-cols-[1fr_auto]"
    >
      <span className="min-w-0">
        <strong className="font-medium underline-offset-4 group-hover:underline">
          {order.number} · {order.name}
        </strong>
        <span className="block break-words text-muted-foreground">
          {order.items.map(({ name, size, quantity }) => `${quantity} × ${name}, ${size}`).join("; ")}
        </span>
        <span className="block text-muted-foreground">
          {formatDate(order.createdAt)} · {formatPrice(order.totalCents)}
          {order.pickup && " · retirada"}
        </span>
      </span>
      <Marks order={order} className="sm:justify-end" />
    </Link>
  );
}

type Marked = Pick<TeamOrderLine, "test" | "status" | "stage" | "pickup" | "gaveUp" | "parcelOut" | "refundByHand" | "invoiceIssued">;

export function Marks({ order, className }: { order: Marked; className?: string }) {
  return (
    <span className={cn("flex flex-wrap content-start gap-1.5", className)}>
      {order.gaveUp && <Badge variant="destructive">Em cancelamento</Badge>}
      {order.parcelOut && <Badge variant="destructive">Falta o pacote ou a etiqueta</Badge>}
      {order.refundByHand && <Badge variant="destructive">Falta confirmar a devolução</Badge>}
      <Badge variant={order.stage === "undelivered" ? "destructive" : "secondary"}>{placeName(order)}</Badge>
      {order.invoiceIssued === false && <Badge variant="outline">Sem nota</Badge>}
      {order.test && <Badge variant="outline">Teste</Badge>}
    </span>
  );
}
