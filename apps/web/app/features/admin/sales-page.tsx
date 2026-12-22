import { saleViews, type TeamSale, type TeamSales, whatsappUrl } from "@romantize/core";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { Ask } from "./ask";
import { formatDate, Page } from "./page";
import { saleMessage, saleMoney, saleProblems, saleStateNames, saleViewNames } from "./sale-words";
import { SaveError, useSave } from "./save";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

const nothing: Record<string, string> = {
  open: "Nenhuma venda espera por ninguém agora.",
  ordered: "Nenhuma venda virou pedido ainda.",
  lost: "Nenhuma venda foi perdida.",
};

/** The sales won in superbaileys, until each becomes an order. */
export function SalesPage({ first, show }: { first: TeamSales; show: string }) {
  const [sales, setSales] = useState(first.sales);
  const change = (after: TeamSale) => setSales((all) => all.map((sale) => (sale.id === after.id ? after : sale)));

  return (
    <Page
      title="Vendas do WhatsApp"
      description="O que foi ganho no superbaileys. Mande o link ao cliente, ou complete por ele, e a venda vira um pedido."
    >
      <nav aria-label="Quais vendas" className="flex flex-wrap gap-2">
        {saleViews.map((view) => (
          <Button key={view} asChild size="sm" variant={view === show ? "default" : "outline"}>
            <Link to={`/admin/vendas?show=${view}`} aria-current={view === show ? "page" : undefined}>
              {saleViewNames[view]}
            </Link>
          </Button>
        ))}
      </nav>
      {sales.length === 0 ? (
        <p className="text-sm text-muted-foreground">{nothing[show]}</p>
      ) : (
        <ul className="grid gap-4">
          {sales.map((sale) => (
            <li key={sale.id}>
              <SaleCard sale={sale} onChange={change} />
            </li>
          ))}
        </ul>
      )}
      {first.more && <p className="text-sm text-muted-foreground">Aqui estão só as 100 mais novas.</p>}
    </Page>
  );
}

function SaleCard({ sale, onChange }: { sale: TeamSale; onChange: (after: TeamSale) => void }) {
  const { save, saving, error } = useSave();
  const { state, link, whatsapp, problem } = sale;
  const isOpen = state === "waiting" || state === "paying";
  const name = sale.name || (sale.erased ? "Dados apagados a pedido do cliente" : "Cliente sem nome");

  async function mark(step: "received" | "returned", done: string) {
    const after = await save(() => api.post<TeamSale>(`/admin/sales/${sale.id}/${step}`, {}));
    if (!after) return;
    toast.success(done);
    onChange(after);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado.");
    } catch {
      toast.error("O navegador não deixou copiar. Use “Preencher pela equipe” e copie o endereço da página.");
    }
  }

  return (
    <Card className="gap-3 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-medium break-words">{name}</h2>
          <p className="break-words text-muted-foreground">
            {sale.items.map((item) => `${item.quantity} × ${item.name}, ${item.size}`).join("; ")}
          </p>
          {sale.items.length > 0 && <p className="text-muted-foreground">{saleMoney(sale)}</p>}
          <p className="break-all text-muted-foreground">
            {formatDate(sale.createdAt)} · venda {sale.externalId}
          </p>
        </div>
        <span className="flex flex-wrap gap-1.5">
          <Badge variant="secondary">{saleStateNames[state]}</Badge>
          {sale.received && <Badge variant="outline">Paga por fora</Badge>}
          {sale.pending && <Badge variant="outline">Mudou no superbaileys</Badge>}
          {sale.test && <Badge variant="outline">Teste</Badge>}
        </span>
      </div>
      {problem && <p className="border-l-2 border-destructive pl-3">{saleProblems[problem]}</p>}
      {sale.pending && (
        <p className="border-l-2 pl-3">A mudança vale quando o pagamento que está aberto terminar sem ser pago.</p>
      )}
      <SaveError error={error} />
      <div className="flex flex-wrap gap-2">
        {sale.order && (
          <Button asChild variant="outline">
            <Link to={`/admin/pedidos/${sale.order}`}>Abrir o pedido {sale.order}</Link>
          </Button>
        )}
        {isOpen && (
          <>
            {whatsapp && (
              <Button asChild>
                <a href={whatsappUrl(whatsapp, saleMessage(sale))} target="_blank" rel="noreferrer">
                  Enviar pelo WhatsApp
                </a>
              </Button>
            )}
            <Button variant="outline" onClick={copy}>
              Copiar o link
            </Button>
            <Button asChild variant="outline">
              <a href={link} target="_blank" rel="noreferrer">
                Preencher pela equipe
              </a>
            </Button>
          </>
        )}
        {isOpen && !sale.received && (
          <Ask
            button="Já recebi o pagamento"
            title="O dinheiro desta venda já entrou?"
            text={
              state === "paying"
                ? "O pagamento que está aberto no site é cancelado, para ninguém pagar duas vezes. Quando o link for completado de novo, o pedido já nasce pago, sem cobrar nada."
                : "Quando o link for completado, o pedido já nasce pago, sem cobrar nada. Use só se o dinheiro chegou por fora do site."
            }
            confirm="Sim, já recebi"
            disabled={saving}
            onConfirm={() => mark("received", "Pagamento registrado.")}
          />
        )}
        {problem === "refund_due" && (
          <Ask
            button="Já devolvi o dinheiro"
            title="Você já devolveu o dinheiro?"
            text="A venda sai desta lista. Isso só registra a devolução, que é feita por vocês."
            confirm="Sim, já devolvi"
            disabled={saving}
            onConfirm={() => mark("returned", "Devolução registrada.")}
          />
        )}
      </div>
    </Card>
  );
}
