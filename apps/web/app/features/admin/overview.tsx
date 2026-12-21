import type { Missing, Overview } from "@romantize/core";
import { CircleCheck } from "lucide-react";
import { Link } from "react-router";
import { formatDate, Page } from "./page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { describeChange, describeMissing, logTitle } from "./words";

function pageOf(item: Missing) {
  if ("field" in item) return item.area === "company" ? "/admin/empresa" : "/admin/envio";
  return item.area === "stock" ? "/admin/estoque" : `/admin/produtos/${item.productId}`;
}

export function OverviewPage({ missing, changes }: Overview) {
  return (
    <Page title="Início" description="O que falta para a loja vender pelo site, e o que a equipe mudou.">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Falta para vender</h2>
            </CardTitle>
            <CardDescription>
              A venda pelo site chega em uma próxima etapa. O WhatsApp continua funcionando.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {missing.length === 0 ? (
              <p className="flex items-center gap-2 text-sm">
                <CircleCheck className="size-4" /> Tudo preenchido.
              </p>
            ) : (
              <ul className="divide-y text-sm">
                {missing.map((item) => (
                  <li key={describeMissing(item)}>
                    <Link to={pageOf(item)} className="block py-2.5 underline-offset-4 hover:underline">
                      {describeMissing(item)}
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
                          {describeChange(change)}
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
