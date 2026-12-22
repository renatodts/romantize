import { refundTime } from "@romantize/core";
import { hasStore, type SiteCatalog } from "../site/catalog-reader";
import { GiveUpContact } from "../site/give-up-contact";
import { ContactLink } from "./contact-link";
import { PolicyPage } from "./policy-page";

export function ShippingPage({ site }: { site: SiteCatalog }) {
  return (
    <PolicyPage site={site} title="Envio e trocas">
      <h2>Envio</h2>
      <p>Enviamos para todo o Brasil, a partir de Florianópolis.</p>
      <p>
        O valor do frete e o prazo dependem do seu endereço.{" "}
        {site.store?.selling
          ? "Na sacola e na compra, os dois aparecem assim que você digita o CEP, antes de pagar."
          : "Mande o seu CEP, e informamos os dois antes de você fechar o pedido."}
      </p>
      {hasStore(site) && (
        <p>Quando o pedido sai, você recebe um email. O código de rastreio, quando houver, fica também na página do pedido.</p>
      )}
      {site.store?.selling && site.store.pickupDays !== null && (
        <>
          <h2>Retirada em Florianópolis</h2>
          <p>
            Quem prefere buscar não paga frete. Escolha a retirada ao finalizar a compra e, depois do pagamento,
            combinamos o lugar e o horário pelo WhatsApp.
          </p>
        </>
      )}
      <h2>Se você desistir da compra</h2>
      {hasStore(site) && (
        <p>
          {!site.store?.selling && "As compras pelo site estão pausadas. Isto vale para quem já comprou por ele. "}
          Enquanto não pagou, você cancela na página do pedido. Depois de pagar, peça o cancelamento na mesma página,{" "}
          <GiveUpContact store={site.store} />, até 7 dias depois de receber. O pedido fica em cancelamento e você recebe um
          email. Combinamos com você a volta das velas, se elas já saíram daqui, e devolvemos todo o valor, com o frete, pelo mesmo meio do pagamento. {refundTime()}
        </p>
      )}
      <p>
        Quem compra a distância, como pelo {hasStore(site) ? "site ou pelo WhatsApp" : "WhatsApp"}, pode desistir em até 7 dias depois de receber o produto e tem de
        volta o que pagou. É o que garante o artigo 49 do Código de Defesa do Consumidor.
      </p>
      <p className="draft">
        Ainda em definição: quem paga o frete da volta e o que fazemos com as velas devolvidas.
      </p>
      <h2>Se a vela chegar com problema</h2>
      <p>Mande uma foto da vela e da embalagem e conte o que aconteceu, para resolvermos com você.</p>
      <p>
        Isso não é desistência: por lei, você tem 30 dias para reclamar de um defeito, e os seus direitos estão nos{" "}
        <a href="/termos">Termos</a>.
      </p>
      <h2>Se o prazo passar</h2>
      <p>
        Fale com a gente. Além de acompanhar a entrega com a transportadora, você pode escolher receber outra vela
        equivalente ou o dinheiro de volta.
      </p>
      <ContactLink className="text-link" />
    </PolicyPage>
  );
}
