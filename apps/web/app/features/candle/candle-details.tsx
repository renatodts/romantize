import type { CatalogProduct } from "@romantize/core";
import { Fragment } from "react";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { SidePanel, useSidePanel } from "../site/side-panel";
import { burnTimes } from "./candle";

// General candle care, waiting for the owner's review with the page "Como acender".
const care = [
  "Na primeira vez, deixe a cera derreter até a borda do copo antes de apagar.",
  "Antes de acender de novo, apare o pavio até cerca de meio centímetro.",
  "Use a vela em uma superfície firme e resistente ao calor, longe de cortinas e correntes de ar.",
  "Mantenha longe de crianças e animais, e nunca deixe a chama acesa sem ninguém por perto.",
];

export function CandleDetails({ candle, selling }: { candle: CatalogProduct; selling: boolean }) {
  const details = useSidePanel();
  const shipping = useSidePanel();
  const lighting = useSidePanel();
  const facts = [
    ["Aroma", candle.scent],
    ["Coleção", candle.collectionName],
    [candle.sizes.length > 1 ? "Tamanhos" : "Tamanho", candle.sizes.map(({ label }) => label).join(", ")],
    ["Tempo de queima", burnTimes(candle).join("\n")],
    ["Cera", "100% vegetal, de coco e soja"],
    ["Feitio", "À mão, em Florianópolis"],
  ];

  return (
    <div className="candle-more">
      <button type="button" onClick={details.open}>
        Detalhes da vela
      </button>
      <button type="button" onClick={shipping.open}>
        Envio
      </button>
      <button type="button" onClick={lighting.open}>
        Como acender
      </button>

      <SidePanel panel={details} title="Detalhes da vela">
        <dl className="facts">
          {facts.map(
            ([name, value]) =>
              value && (
                <Fragment key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </Fragment>
              ),
          )}
        </dl>
      </SidePanel>
      <SidePanel panel={shipping} title="Envio">
        <p>Enviamos para todo o Brasil.</p>
        <p>
          {selling
            ? "O frete e o prazo aparecem na sacola, assim que você digita o seu CEP."
            : "Para saber o frete e o prazo até o seu endereço, fale com a gente."}
        </p>
        <WhatsappButton className="text-link" message={generalQuestion}>
          Falar no WhatsApp
        </WhatsappButton>
        <a className="text-link" href="/envio-e-trocas">
          Envio e trocas
        </a>
      </SidePanel>
      <SidePanel panel={lighting} title="Como acender">
        <ol className="care">
          {care.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <a className="text-link" href="/como-acender">
          Ver todos os cuidados
        </a>
      </SidePanel>
    </div>
  );
}
