import type { SiteCatalog } from "../site/catalog-reader";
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
          ? "Na compra pelo site, os dois aparecem assim que você digita o CEP, antes de pagar."
          : "Mande o seu CEP, e informamos os dois antes de você fechar o pedido."}
      </p>
      <h2>Se você desistir da compra</h2>
      <p>
        Quem compra a distância, como pelo {site.store?.selling ? "site ou pelo WhatsApp" : "WhatsApp"}, pode desistir em até 7 dias depois de receber o produto e tem de
        volta o que pagou. É o que garante o artigo 49 do Código de Defesa do Consumidor.
      </p>
      <h2>Se a vela chegar com problema</h2>
      <p>Mande uma foto da vela e da embalagem e conte o que aconteceu, para resolvermos com você.</p>
      <ContactLink className="text-link" />
    </PolicyPage>
  );
}
