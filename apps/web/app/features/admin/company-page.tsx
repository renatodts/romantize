import type { CompanyForm, PanelSettings } from "@romantize/core";
import { Page } from "./page";
import { SettingsForm } from "./settings-form";
import { TextField } from "./text-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

type FieldSpec = [name: keyof CompanyForm, label: string, hint?: string, className?: string];

const identity: FieldSpec[] = [
  ["legalName", "Razão social"],
  ["cnpj", "CNPJ"],
  ["stateRegister", "Inscrição estadual (opcional)", "Vai na etiqueta dos pedidos com nota. Deixe vazio se a empresa não tem."],
  ["email", "Email de contato"],
  ["whatsapp", "WhatsApp", "Todos os botões da página inicial usam este número."],
];

const address: FieldSpec[] = [
  ["cep", "CEP"],
  ["street", "Rua", undefined, "md:col-span-2"],
  ["number", "Número"],
  ["complement", "Complemento"],
  ["district", "Bairro"],
  ["city", "Cidade", undefined, "md:col-span-2"],
  ["state", "Estado"],
];

export function CompanyPage({ settings }: { settings: PanelSettings }) {
  return (
    <Page title="Empresa" description="O que você preencher aqui aparece no rodapé da página inicial.">
      <SettingsForm area="company" settings={settings} success="Salvo. O site já mostra a mudança.">
        {({ draft, change, problem }) => {
          const show = ([name, label, hint, className]: FieldSpec) => (
            <TextField
              key={name}
              label={label}
              hint={hint}
              className={className}
              value={draft[name]}
              onValue={(value) => change({ [name]: value })}
              problem={problem(name)}
            />
          );
          return (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2>Identificação e contato</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-5 md:grid-cols-2">{identity.map(show)}</CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2>Endereço</h2>
                  </CardTitle>
                  <CardDescription>Fica visível para qualquer visitante do site.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-5 md:grid-cols-3">{address.map(show)}</CardContent>
              </Card>
            </>
          );
        }}
      </SettingsForm>
    </Page>
  );
}
