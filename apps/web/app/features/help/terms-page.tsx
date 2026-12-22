import type { SiteCatalog } from "../site/catalog-reader";
import { Company, PolicyPage } from "./policy-page";

export function TermsPage({ site }: { site: SiteCatalog }) {
  return (
    <PolicyPage site={site} title="Termos">
      <h2>O site</h2>
      <p>Este site apresenta as velas da Romantize, com aromas, tamanhos e preços.</p>
      <h2>Pedidos</h2>
      {site.store?.selling ? (
        <>
          <p>
            Você pode comprar pelo site ou pelo WhatsApp. No site, o preço, o frete e o prazo aparecem antes de você
            pagar, e o pagamento é por Pix.
          </p>
          <p>
            A vela fica reservada enquanto o código do Pix vale. Se o tempo acabar sem o pagamento, o pedido é encerrado e
            nada é cobrado.
          </p>
        </>
      ) : (
        <p>
          Os pedidos são feitos pelo WhatsApp. Na conversa confirmamos se a vela está disponível, o frete, o prazo e o
          pagamento. O site ainda não recebe pagamentos.
        </p>
      )}
      <p>
        Veja também <a href="/envio-e-trocas">Envio e trocas</a>.
      </p>
      <h2>Uso das velas</h2>
      <p>
        Velas têm chama e pedem cuidado. Antes de usar, leia <a href="/como-acender">Como acender</a>.
      </p>
      <h2>Textos, fotos e marca</h2>
      <p>O nome, o logo, os textos e as fotos do site são da Romantize. Para usar algum deles, fale com a gente antes.</p>
      <h2>Seus direitos</h2>
      <p>
        Nada aqui diminui os direitos que a lei brasileira dá a quem compra. Sobre os seus dados, leia{" "}
        <a href="/privacidade">Privacidade</a>.
      </p>
      <h2>Quem somos</h2>
      <Company store={site.store} />
    </PolicyPage>
  );
}
