import type { Overview } from "@romantize/core";
import { CircleCheck, ReceiptText } from "lucide-react";
import { Link } from "react-router";
import { formatDate, Page } from "./page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { describeChange, groupMissing, logTitle } from "./words";

export function OverviewPage({ missing, changes, orders }: Overview) {
  return (
    <Page title="Início" description="O que falta para a loja vender pelo site, e o que a equipe mudou.">
      <Link
        to="/admin/pedidos"
        className="group flex items-center gap-3 rounded-xl border bg-card p-4 text-sm shadow-xs"
      >
        <ReceiptText className="size-5 shrink-0" />
        <span className="underline-offset-4 group-hover:underline">
          {orders === 0 ? (
            "Nenhum pedido ou venda espera por vocês."
          ) : (
            <strong className="font-medium">
              {orders === 1 ? "1 compra espera por vocês" : `${orders} compras esperam por vocês`}
            </strong>
          )}
        </span>
      </Link>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Falta para vender</h2>
            </CardTitle>
            <CardDescription>
              A venda pelo site só abre com tudo isto preenchido. Enquanto isso, o WhatsApp continua funcionando.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {missing.length === 0 ? (
              <p className="flex items-center gap-2 text-sm">
                <CircleCheck className="size-4" /> Tudo preenchido.
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {groupMissing(missing).map((page) => (
                  <li key={page.path}>
                    <Link to={page.path} className="group block py-2.5">
                      <strong className="font-medium underline-offset-4 group-hover:underline">{page.title}</strong>
                      <span className="block text-muted-foreground">Falta: {page.missing}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Últimas alterações</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {changes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ninguém mudou nada ainda.</p>
            ) : (
              <ul className="divide-y text-sm">
                {changes.map((entry) => (
                  <li key={`${entry.at} ${entry.area} ${entry.subject}`} className="py-2.5">
                    <p className="flex flex-wrap justify-between gap-x-3">
                      <strong className="font-medium">{logTitle(entry)}</strong>
                      <span className="text-muted-foreground">
                        {entry.by}, {formatDate(entry.at)}
                      </span>
                    </p>
                    <ul className="mt-0.5 text-muted-foreground">
                      {entry.changes.map((change) => (
                        <li key={`${change.size} ${change.field}`} className="break-words">
                          {describeChange(change, entry.area)}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
