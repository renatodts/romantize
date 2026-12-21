import type { PanelSettings } from "@romantize/core";
import { Page } from "./page";
import { SettingsForm } from "./settings-form";
import { TextField } from "./text-field";
import { Card, CardContent } from "./ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "./ui/field";
import { Switch } from "./ui/switch";

export function ShippingPage({ settings }: { settings: PanelSettings }) {
  return (
    <Page title="Envio" description="A loja vai usar estes dados para calcular o frete e o prazo.">
      <SettingsForm area="shipping" settings={settings} success="Salvo.">
        {({ draft, change, problem }) => (
          <Card>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <TextField
                label="CEP de origem"
                hint="De onde as velas são enviadas."
                value={draft.originCep}
                onValue={(originCep) => change({ originCep })}
                problem={problem("originCep")}
              />
              <TextField
                label="Prazo de preparo (dias)"
                hint="Do pagamento até a vela sair para entrega."
                inputMode="numeric"
                value={draft.preparationDays}
                onValue={(preparationDays) => change({ preparationDays })}
                problem={problem("preparationDays")}
              />
              <Field orientation="horizontal" className="md:col-span-2">
                <Switch
                  id="pickup"
                  checked={draft.pickup}
                  onCheckedChange={(pickup) => change({ pickup })}
                  aria-describedby="pickup-hint"
                />
                <FieldContent>
                  <FieldLabel htmlFor="pickup">Oferecer retirada em Florianópolis</FieldLabel>
                  <FieldDescription id="pickup-hint">O cliente poderá buscar o pedido, sem frete.</FieldDescription>
                </FieldContent>
              </Field>
            </CardContent>
          </Card>
        )}
      </SettingsForm>
    </Page>
  );
}
