import { formatWhatsapp, type IntegrationStatus, type TeamContacts } from "@romantize/core";
import { Search } from "lucide-react";
import { useState } from "react";
import { Form, Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { Lines, Part } from "./part";
import { formatDate, Page } from "./page";
import { describeMessage } from "./sale-words";
import { SaveError, useSave } from "./save";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface IntegrationPageProps {
  first: IntegrationStatus;
  contacts: TeamContacts;
  q: string;
}

const never = "Ainda não";
const at = (time: string | null) => (time ? formatDate(time) : never);

export function IntegrationPage({ first, contacts, q }: IntegrationPageProps) {
  const [status, setStatus] = useState(first);
  const { save, saving, error } = useSave();
  const navigate = useNavigate();

  async function retry() {
    const after = await save(() => api.post<IntegrationStatus>("/admin/integration/retry", {}));
    if (!after) return;
    setStatus(after);
    toast.success("A loja vai tentar de novo em instantes.");
  }
  async function simulate() {
    if (!(await save(() => api.post<IntegrationStatus>("/admin/integration/simulate", {})))) return;
    toast.success("Uma venda de exemplo chegou.");
    await navigate("/admin/pedidos?show=crm");
  }

  const sending = { on: "Ligado", simulated: "Simulado, porque falta o endereço", off: "Desligado" }[status.sends];
  return (
    <Page
      title="Integração"
      description="A conversa da loja com o CRM: contatos e vendas vêm de lá, e os pedidos vão daqui."
      action={
        status.test && (
          <Button variant="outline" onClick={simulate} disabled={saving}>
            Simular uma venda
          </Button>
        )
      }
    >
      <SaveError error={error} />
      {status.stoppedCount > 0 && (
        <section aria-labelledby="stopped" className="grid gap-3 rounded-xl border border-destructive p-4 text-sm">
          <h2 id="stopped" className="font-medium">
            {status.stoppedCount === 1 ? "1 pedido não chegou ao CRM" : `${status.stoppedCount} pedidos não chegaram ao CRM`}
          </h2>
          <p>A loja tentou por 3 dias e parou. Os pedidos continuam certos aqui. Quando o problema estiver resolvido, tente de novo.</p>
          <ul>
            {status.stopped.map(({ number, problem }) => (
              <li key={number}>
                <Link to={`/admin/pedidos/${number}`} className="underline underline-offset-4">
                  Pedido {number}
                </Link>
                : {problem}
              </li>
            ))}
          </ul>
          <Button className="w-fit" onClick={retry} disabled={saving}>
            Tentar de novo
          </Button>
        </section>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Part title="O que está ligado">
          <Lines
            lines={[
              ["Receber contatos e vendas", status.receives ? "Ligado" : "Desligado"],
              ["Deixar o CRM ler a loja", status.isRead ? "Ligado" : "Desligado"],
              ["Avisar dos pedidos", sending],
              ...(status.writes ? [["Enviar mensagens pelo CRM", "Ligado"] as const] : []),
              ...(status.asks ? [["Criar e mudar vendas pelo CRM", "Ligado"] as const] : []),
              ["Reler o que mudou lá", status.feeds ? "Ligado, a cada 10 minutos" : "Desligado"],
            ]}
          />
        </Part>
        <Part title="Últimas conversas">
          <Lines
            lines={[
              ["Última mensagem recebida", at(status.lastIn)],
              ["Último pedido avisado", at(status.lastOut)],
              ["Última releitura", at(status.lastRead)],
              ...(status.readProblem ? [["Problema na releitura", status.readProblem] as const] : []),
              ["Pedidos esperando envio", String(status.waiting)],
            ]}
          />
        </Part>
      </div>
      <Part title="Mensagens">
        {status.messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma mensagem nos últimos 30 dias.</p>
        ) : (
          <ul className="divide-y text-sm">
            {status.messages.map((message) => {
              const { title, way, result, problem, bad } = describeMessage(message);
              return (
                <li key={`${message.at} ${title} ${message.direction}`} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                  <span className="min-w-0 break-all">
                    {title}
                    <span className="block text-muted-foreground">
                      {way}, {formatDate(message.at)}
                    </span>
                    {problem && <span className="block">{problem}</span>}
                  </span>
                  <Badge variant={bad ? "destructive" : "secondary"} className="self-center">{result}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Part>
      <Contacts key={q} first={contacts} q={q} total={status.contacts} />
    </Page>
  );
}

function Contacts({ first, q, total }: { first: TeamContacts; q: string; total: number }) {
  const [contacts, setContacts] = useState(first.contacts);
  const [more, setMore] = useState(first.more);
  const { save, saving, error } = useSave();

  async function next() {
    const query = new URLSearchParams({ q, after: contacts.at(-1)?.id ?? "" });
    const page = await save(() => api.get<TeamContacts>(`/admin/contacts?${query}`));
    if (!page) return;
    setContacts((current) => [...current, ...page.contacts]);
    setMore(page.more);
  }

  return (
    <Part title={`Contatos (${total})`}>
      <div className="grid gap-4 text-sm">
        <p className="text-muted-foreground">É uma cópia. Para mudar um contato, mude no CRM.</p>
        {(total > 0 || q) && (
          <Form role="search" className="flex gap-2" action="/admin/integracao" preventScrollReset>
            <Input name="q" type="search" defaultValue={q} aria-label="Buscar por nome, WhatsApp ou email" placeholder="Nome, WhatsApp ou email" />
            <Button type="submit" variant="outline">
              <Search /> Buscar
            </Button>
          </Form>
        )}
        {contacts.length === 0 ? (
          <p>{q ? "Nenhum contato tem este texto." : "Nenhum contato chegou ainda."}</p>
        ) : (
          <ul className="divide-y">
            {contacts.map(({ id, name, whatsapp, email }) => (
              <li key={id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span className="min-w-0 break-words">{name || "Sem nome"}</span>
                <span className="min-w-0 break-all text-muted-foreground">
                  {[whatsapp && formatWhatsapp(whatsapp), email].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
        <SaveError error={error} />
        {more && (
          <Button variant="outline" className="w-fit" onClick={next} disabled={saving}>
            {saving ? "Buscando…" : "Ver mais contatos"}
          </Button>
        )}
      </div>
    </Part>
  );
}
